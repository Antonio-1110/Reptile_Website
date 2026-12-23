"""Storing shop images: checked, stripped of metadata (phone photos carry GPS) and shrunk before they're kept."""
import io
import uuid

from django.core.files.base import ContentFile
from django.core.files.storage import default_storage
from django.utils.translation import gettext as _
from PIL import Image, ImageOps
from rest_framework.exceptions import ValidationError

from post.serializer import MAX_PHOTO_PIXELS, MAX_PHOTO_SIZE_BYTES

# A banner spans the page (about 1200px wide, so 2400px on a 2x screen); animal photos show in cards.
BANNER_SIZE = (2400, 2400)
ANIMAL_PHOTO_SIZE = (1200, 1200)
QUALITY = 85


def store_image(upload, folder, size, field):
    """Saves `upload` as a WebP that fits in `size` under `folder`, and returns its storage name."""
    if upload.size > MAX_PHOTO_SIZE_BYTES:
        raise ValidationError({field: [_('"%(name)s" is larger than 5 MB.') % {'name': upload.name}]})
    try:
        upload.seek(0)
        with Image.open(upload) as original:
            width, height = original.size
            if width * height > MAX_PHOTO_PIXELS:
                raise ValidationError({field: [
                    _('"%(name)s" has too many pixels. Use a photo under 50 megapixels.') % {'name': upload.name}
                ]})
            image = ImageOps.exif_transpose(original)
            icc_profile = original.info.get('icc_profile')
            if image.mode not in ('RGB', 'RGBA'):
                image = image.convert('RGBA' if 'A' in image.getbands() or 'transparency' in image.info else 'RGB')
            image.thumbnail(size)
            image.info = {}
            buffer = io.BytesIO()
            options = {'icc_profile': icc_profile} if icc_profile else {}
            image.save(buffer, format='WEBP', quality=QUALITY, **options)
    except (OSError, ValueError, Image.DecompressionBombError):
        raise ValidationError({field: [_('"%(name)s" could not be read as an image.') % {'name': upload.name}]})
    return default_storage.save(f'{folder}/{uuid.uuid4().hex}.webp', ContentFile(buffer.getvalue()))


def image_url(request, name):
    if not name:
        return None
    url = default_storage.url(name)
    return request.build_absolute_uri(url) if request else url


def shop_folder(account):
    return f'shops/{account.pk}'
