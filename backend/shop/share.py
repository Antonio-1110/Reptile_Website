"""
Link preview for a shop page shared to LINE or Facebook (see post/share.py for why): the seller's name,
a line of their story and their banner, then straight on to reptilian.app/@name.
"""
from urllib.parse import quote

from django.conf import settings
from django.views.decorators.cache import cache_page
from django.views.decorators.http import require_GET

from account.views import public_sellers
from post.share import GENERIC_DESCRIPTION, GENERIC_TITLE, _page

from .images import image_url
from .models import Shop

DESCRIPTION_LENGTH = 150


@require_GET
@cache_page(60 * 5)
def shop_share(request, username):
    seller = public_sellers().filter(username__iexact=username).first()
    if seller is None:
        return _page(
            request, title=GENERIC_TITLE, description=GENERIC_DESCRIPTION, image='',
            target=f'{settings.FRONTEND_URL}/marketplace', status=404,
        )
    shop = Shop.objects.filter(account=seller).first()
    about = ' '.join(((shop.story if shop else '') or seller.bio or '').split())
    if len(about) > DESCRIPTION_LENGTH:
        about = about[:DESCRIPTION_LENGTH - 1] + '…'
    return _page(
        request,
        title=f'{seller.get_display_name()} · Reptilian',
        description=about or '台灣爬蟲市集的賣場 A shop on Reptilian, the reptile marketplace in Taiwan',
        image=image_url(request, shop.banner) if shop and shop.banner else '',
        target=f'{settings.FRONTEND_URL}/@{quote(seller.username, safe="")}',
    )
