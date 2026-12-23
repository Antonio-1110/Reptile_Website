"""
Link previews for listings shared to LINE (and anywhere else that reads Open Graph tags).

LINE's link crawler doesn't run JavaScript, so a listing URL on the single-page app previews as the
generic site card. Shared links therefore point at www.reptilian.app/s/posts/<id>, which the frontend's
host proxies here (Frontend/vercel.json): a tiny page whose tags carry the listing's title, price, place
and cover photo, and which sends people on to the listing page straight away.

Only what the public listing page already shows goes in: never contact details or the seller's account
fields. Hidden listings, and live animals still waiting on a species review, get the generic card.
"""
from decimal import Decimal

from django.conf import settings
from django.http import HttpResponse
from django.utils.html import format_html
from django.views.decorators.cache import cache_page
from django.views.decorators.http import require_GET

from .models import BasePost, EquipmentPost, LiveAnimalPost

SITE_NAME = 'Reptilian'
GENERIC_TITLE = 'Reptilian — 台灣爬蟲市集 Reptile Marketplace'
GENERIC_DESCRIPTION = '台灣爬蟲市集：買賣爬蟲、兩棲與飼養用品。Buy and sell reptiles and supplies in Taiwan.'


def _price(price):
    if price is None:
        return '價格私訊 Price on request'
    amount = Decimal(price).quantize(Decimal('1'))
    return f'NT${amount:,}'


def _absolute(request, url):
    if not url:
        return f'{settings.FRONTEND_URL}/og-image.png'
    return url if url.startswith(('http://', 'https://')) else request.build_absolute_uri(url)


def _page(request, *, title, description, image, target, status=200):
    html = format_html(
        '<!DOCTYPE html>\n<html lang="zh-Hant"><head><meta charset="utf-8">'
        '<title>{title}</title>'
        '<meta name="robots" content="noindex">'
        '<meta name="description" content="{description}">'
        '<meta property="og:type" content="website">'
        '<meta property="og:site_name" content="{site}">'
        '<meta property="og:title" content="{title}">'
        '<meta property="og:description" content="{description}">'
        '<meta property="og:image" content="{image}">'
        '<meta property="og:url" content="{target}">'
        '<meta property="og:locale" content="zh_TW">'
        '<meta name="twitter:card" content="summary_large_image">'
        '<link rel="canonical" href="{target}">'
        '<meta http-equiv="refresh" content="0; url={target}">'
        '</head><body><p><a href="{target}">{title}</a></p></body></html>',
        title=title, description=description, image=_absolute(request, image), target=target, site=SITE_NAME,
    )
    response = HttpResponse(html, status=status)
    response['Cache-Control'] = 'public, max-age=300'
    return response


def _listing_page(request, post, path, subject):
    if post is None:
        return _page(
            request, title=GENERIC_TITLE, description=GENERIC_DESCRIPTION, image='',
            target=f'{settings.FRONTEND_URL}/marketplace', status=404,
        )
    location = BasePost.Locations(post.location).label.strip() if post.location else ''
    rehoming = getattr(post, 'is_rehoming', False)
    sold = (' · 已領養 Adopted' if rehoming else ' · 已售出 Sold') if post.status == BasePost.Status.SOLD else ''
    price = '免費送養 Free to a good home' if rehoming else _price(post.price)
    description = ' · '.join(part for part in (price, location, subject) if part) + sold
    return _page(
        request, title=post.title, description=description, image=post.image,
        target=f'{settings.FRONTEND_URL}{path}{post.pk}',
    )


@require_GET
@cache_page(60 * 5)
def live_animal_share(request, pk):
    post = (
        LiveAnimalPost.objects.filter(LiveAnimalPost.PUBLISHED, pk=pk).select_related('species').first()
    )
    return _listing_page(request, post, '/posts/', post.species.name if post else '')


@require_GET
@cache_page(60 * 5)
def equipment_share(request, pk):
    post = EquipmentPost.objects.filter(is_hidden=False, account__is_active=True, pk=pk).first()
    return _listing_page(request, post, '/equipment/', post.get_category_display() if post else '')
