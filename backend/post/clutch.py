"""
Clutch listings: one live-animal listing holding several animals (a clutch, or a group of siblings),
each with its own sex, morph, price and status (ClutchAnimal).

The listing itself stays the unit everything else works with (search, filters, favorites, inquiries,
limits), so its own `price` and `status` are kept in step with its animals here:
- price: the lowest asking price among the animals still for sale (then reserved, then any);
- status: available while any animal is, else reserved while any is, else sold.
An expired listing stays expired until its seller renews it (post/expiry.py).
"""
from django.conf import settings
from django.db import transaction
from django.utils.translation import gettext as _
from rest_framework import serializers

from .models import BasePost, ClutchAnimal

Status = BasePost.Status
# Fields of a listing that sync() writes.
SYNCED_FIELDS = ['price', 'status', 'search_title', 'search_body']


def derived_price(animals):
    for statuses in ({Status.AVAILABLE}, {Status.RESERVED}, {Status.AVAILABLE, Status.RESERVED, Status.SOLD}):
        prices = [animal.price for animal in animals if animal.status in statuses and animal.price is not None]
        if prices:
            return min(prices)
    return None


def derived_status(animals):
    statuses = {animal.status for animal in animals}
    for status in (Status.AVAILABLE, Status.RESERVED):
        if status in statuses:
            return status
    return Status.SOLD


def sync(post):
    """Puts the listing's price and status (and search text) in step with its animals, if it has any."""
    forget_cached_animals(post)
    animals = list(post.clutch_animals.all())
    if not animals:
        # The animals' genes may have been in the search text; rebuild it without them.
        post.save(update_fields=['search_title', 'search_body'])
        return post
    post.price = derived_price(animals)
    if post.status != Status.EXPIRED:
        post.status = derived_status(animals)
    post.save(update_fields=SYNCED_FIELDS)
    return post


def forget_cached_animals(post):
    # Listings are loaded with their animals prefetched; after a change those would be stale.
    getattr(post, '_prefetched_objects_cache', {}).pop('clutch_animals', None)


def genetics_text(post):
    """Every animal's genes, for the listing's search text and gene filter ('' without a clutch)."""
    if post.pk is None:
        return ''
    return '/'.join(animal.genetics for animal in post.clutch_animals.all() if animal.genetics)


def summary(animals):
    """How many animals the clutch has, by status; None for a listing without one."""
    if not animals:
        return None
    counts = {status: 0 for status in (Status.AVAILABLE, Status.RESERVED, Status.SOLD)}
    for animal in animals:
        counts[animal.status] = counts.get(animal.status, 0) + 1
    return {'count': len(animals), **counts}


def check_animal_count(animals):
    limit = settings.CLUTCH_MAX_ANIMALS
    if len(animals) == 1:
        raise serializers.ValidationError({'clutch': [_('A clutch needs at least 2 animals. List a single animal on its own.')]})
    if len(animals) > limit:
        raise serializers.ValidationError({'clutch': [_('A clutch listing can hold up to %(count)s animals.') % {'count': limit}]})


@transaction.atomic
def write_animals(post, animals):
    """
    Makes `animals` (validated dicts, in order) the listing's clutch: an entry with an `id` updates that
    animal, one without adds an animal, and animals left out are removed. An empty list turns the
    listing back into a single-animal listing.
    """
    current = {animal.pk: animal for animal in post.clutch_animals.select_for_update()}
    kept, newly_sold = [], []
    for position, data in enumerate(animals):
        animal_id = data.get('id')
        animal = current.get(animal_id) if animal_id else None
        if animal_id and animal is None:
            raise serializers.ValidationError({'clutch': [_('This clutch has no animal with id %(id)s.') % {'id': animal_id}]})
        was_sold = animal is not None and animal.status == Status.SOLD
        animal = animal or ClutchAnimal(post=post)
        for field in ('label', 'sex', 'genetics', 'price', 'status'):
            if field in data:
                setattr(animal, field, data[field])
        animal.position = position
        animal.save()
        kept.append(animal.pk)
        # A new animal listed as sold was never for sale here, so it isn't a sale to count.
        if animal_id and not was_sold and animal.status == Status.SOLD:
            newly_sold.append(animal)
    post.clutch_animals.exclude(pk__in=kept).delete()
    sync(post)
    _record_sales(post, newly_sold)
    return post


def apply_listing_status(post, status):
    """
    The seller set the whole listing's status (e.g. "Mark as sold" on My listings): carry it to the
    animals. Sold sells every animal; reserved holds the ones still available; available frees the held
    ones. Sold animals stay sold.
    """
    forget_cached_animals(post)
    animals = list(post.clutch_animals.all())
    if status == Status.SOLD:
        changes = {Status.AVAILABLE: Status.SOLD, Status.RESERVED: Status.SOLD}
    elif status == Status.RESERVED:
        changes = {Status.AVAILABLE: Status.RESERVED}
    elif status == Status.AVAILABLE:
        changes = {Status.RESERVED: Status.AVAILABLE}
        if all(animal.status == Status.SOLD for animal in animals):
            raise serializers.ValidationError({'status': _('Every animal in this clutch is sold. Edit the clutch to put one back on sale.')})
    else:
        return
    newly_sold = []
    for animal in animals:
        if animal.status in changes:
            animal.status = changes[animal.status]
            animal.save(update_fields=['status'])
            if animal.status == Status.SOLD:
                newly_sold.append(animal)
    _record_sales(post, newly_sold)


def _record_sales(post, animals):
    from market import services as market
    for animal in animals:
        market.record_listing_event(post, market.ListingEvent.Kind.SOLD, price=animal.price, sex=animal.sex, clutch_animal_id=animal.pk)
