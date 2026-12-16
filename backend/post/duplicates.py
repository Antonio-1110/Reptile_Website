"""
Duplicate-post detection: the same animal (or item) posted again by the same seller, the habit that
makes LINE groups noisy. Two signals:

- the same title, species (or equipment type) and price as one of the seller's own unsold listings;
- a photo that is (nearly) the same as one on another of the seller's unsold listings, compared by a
  perceptual hash so re-saved, resized or re-compressed copies still match.

Either one stops the post with a `duplicate_of` pointer to the existing listing, unless the seller says
it's a different animal (`confirm_not_duplicate`): breeders often sell several look-alike hatchlings
from one clutch. Confirmed duplicates are marked (`duplicate_confirmed`) so staff can spot abuse.
"""
import re

from django.utils.translation import gettext as _
from PIL import Image, ImageOps

# Photos whose 64-bit hashes differ in at most this many bits are treated as the same photo. Re-saving
# or resizing a photo flips a few bits; two different animals photographed alike rarely come this close.
PHOTO_MATCH_BITS = 5


def photo_hash(fileobj):
    """A 64-bit difference hash (dHash) of an image, as 16 hex digits."""
    fileobj.seek(0)
    with Image.open(fileobj) as image:
        small = ImageOps.exif_transpose(image).convert('L').resize((9, 8), Image.Resampling.LANCZOS)
    pixels = list(small.getdata())
    bits = 0
    for row in range(8):
        for col in range(8):
            left, right = pixels[row * 9 + col], pixels[row * 9 + col + 1]
            bits = (bits << 1) | (left > right)
    return f'{bits:016x}'


def hash_distance(first, second):
    return bin(int(first, 16) ^ int(second, 16)).count('1')


def normalize_title(title):
    return re.sub(r'[\W_]+', '', (title or '').casefold())


def _models():
    from .models import EquipmentPost, LiveAnimalPost
    return LiveAnimalPost, EquipmentPost


def _own_unsold(account, model):
    return model.objects.filter(account=account).exclude(status=model.Status.SOLD)


def describe(post):
    """The pointer sent back with a duplicate error, so the client can link to the existing listing."""
    LiveAnimalPost, _equipment = _models()
    return {'id': post.pk, 'category': 'live_animal' if isinstance(post, LiveAnimalPost) else 'equipment', 'title': post.title}


def find_text_duplicate(account, model, attrs, exclude_pk=None):
    """The seller's own unsold listing with the same title, species/type and price, if any."""
    key = normalize_title(attrs.get('title'))
    if not key:
        return None
    candidates = _own_unsold(account, model).exclude(pk=exclude_pk)
    LiveAnimalPost, _equipment = _models()
    if model is LiveAnimalPost:
        species = attrs.get('species')
        if species is None:
            return None  # a species still waiting on review can't be compared yet
        candidates = candidates.filter(species=species)
    elif 'category' in attrs:
        candidates = candidates.filter(category=attrs['category'])
    candidates = candidates.filter(price=attrs.get('price')) if attrs.get('price') is not None else candidates.filter(price__isnull=True)
    for post in candidates.only('id', 'title'):
        if normalize_title(post.title) == key:
            return post
    return None


def find_photo_duplicate(account, hashes, exclude=None):
    """The seller's own unsold listing (of either kind) with a photo matching one of `hashes`, if any."""
    if not hashes:
        return None
    for model in _models():
        candidates = _own_unsold(account, model).exclude(photo_hashes={})
        if exclude is not None and isinstance(exclude, model):
            candidates = candidates.exclude(pk=exclude.pk)
        for post in candidates.only('id', 'title', 'photo_hashes'):
            for existing in (post.photo_hashes or {}).values():
                if any(hash_distance(existing, new) <= PHOTO_MATCH_BITS for new in hashes):
                    return post
    return None


class DuplicateListing(Exception):
    """
    Raised (from a serializer or view) for a repost. common/exceptions.py answers it with a 400 of
    `{"detail": message, "duplicate_of": [{"id", "category", "title"}]}`; a ValidationError would turn the
    pointer's id into a string.
    """

    def __init__(self, message, pointer):
        super().__init__(message)
        self.message = message
        self.pointer = pointer


def duplicate_error(post, reason):
    message = (
        _('You already have this listing: "%(title)s". Edit or renew that one instead, or confirm this is a different animal.')
        if reason == 'text' else
        _('These photos are already on your listing "%(title)s". Edit that one instead, or confirm this is a different animal.')
    ) % {'title': post.title}
    return DuplicateListing(message, describe(post))
