"""
Listings that nobody has touched for a while go stale: the animal was sold elsewhere and the seller
forgot. A listing not renewed for settings.LISTING_EXPIRE_DAYS gets an alert asking the seller to
renew it; if they don't within settings.LISTING_EXPIRY_GRACE_DAYS it expires: it leaves the
marketplace (its page stays, like a sold listing) until they renew it. Run daily:

    python manage.py expire_listings
"""
from datetime import timedelta

from django.conf import settings
from django.db.models import Q
from django.db.models.functions import Coalesce
from django.utils import timezone
from django.utils.translation import gettext as _

from alerts.services import listing_path, notify
from market import services as market
from market.models import ListingEvent

from .models import BasePost, EquipmentPost, LiveAnimalPost

ON_SALE = [BasePost.Status.AVAILABLE, BasePost.Status.RESERVED]


def run(now=None):
    """Warn and expire; returns (warned, expired) counts."""
    now = now or timezone.now()
    stale_before = now - timedelta(days=settings.LISTING_EXPIRE_DAYS)
    grace_before = now - timedelta(days=settings.LISTING_EXPIRY_GRACE_DAYS)
    warned = expired = 0
    for model in (LiveAnimalPost, EquipmentPost):
        # A seller in away mode (seller tools) isn't asked: they said they're away, and come back to it.
        away = Q(account__away_since__isnull=False) & (Q(account__away_until__isnull=True) | Q(account__away_until__gte=timezone.localdate(now)))
        on_sale = model.objects.filter(status__in=ON_SALE, is_hidden=False).exclude(auctions__status='active').exclude(away).annotate(
            last_renewed=Coalesce('renewed_at', 'created_at'),
        ).filter(last_renewed__lt=stale_before).select_related('account')
        for post in on_sale.filter(expiry_warned_at__isnull=True):
            title = post.title
            notify([post.account], lambda: (
                _('Is "%(title)s" still for sale?') % {'title': title},
                _('Renew it on My listings within %(days)s days to keep it on the marketplace.') % {'days': settings.LISTING_EXPIRY_GRACE_DAYS},
            ), link='/my-listings')
            model.objects.filter(pk=post.pk).update(expiry_warned_at=now)
            warned += 1
        for post in on_sale.filter(expiry_warned_at__lt=grace_before):
            title = post.title
            model.objects.filter(pk=post.pk).update(status=BasePost.Status.EXPIRED)
            # update() skips the save signals that record market events, so record this one here.
            market.record_listing_event(post, ListingEvent.Kind.EXPIRED, when=now)
            notify([post.account], lambda: (
                _('"%(title)s" has expired') % {'title': title},
                _('It is no longer on the marketplace. Renew it on My listings if it is still for sale.'),
            ), link=listing_path(post))
            expired += 1
    return warned, expired


def renew(post):
    """The seller confirms it's still for sale: back on the marketplace, and the clock starts again."""
    if post.status == BasePost.Status.EXPIRED:
        post.status = BasePost.Status.AVAILABLE
    post.renewed_at = timezone.now()
    post.expiry_warned_at = None
    post.save(update_fields=['status', 'renewed_at', 'expiry_warned_at'])
    return post
