"""
Saved searches and their alerts, in one place: what a saved query may contain, which new listings
match it, and alerting the owner on the site (run `manage.py send_search_alerts` every few hours).
Unread alerts reach the inbox only in a summary (alerts/services.py send_digests).
"""
from django.conf import settings
from django.db.models import Q
from django.http import QueryDict
from django.utils import timezone
from django.utils.translation import gettext as _, ngettext

from alerts.services import notify
from common.money import format_money

from . import search
from .filters import EquipmentPostFilter, LiveAnimalPostFilter
from .models import LiveAnimalPost, SavedSearch

ListingType = SavedSearch.ListingType
FILTERS = {ListingType.LIVE_ANIMAL: LiveAnimalPostFilter, ListingType.EQUIPMENT: EquipmentPostFilter}
# The listings the public sees, and where on the site a listing's page is.
PUBLISHED = {
    ListingType.LIVE_ANIMAL: LiveAnimalPost.PUBLISHED,
    ListingType.EQUIPMENT: Q(is_hidden=False, account__is_active=True),
}
PAGE_PATHS = {ListingType.LIVE_ANIMAL: 'posts', ListingType.EQUIPMENT: 'equipment'}
# How many new listings one alert lists (the rest are counted).
LISTINGS_PER_EMAIL = 10


def normalize_query(query, listing_type=ListingType.LIVE_ANIMAL):
    """Checks a query string for that listing API and returns it in a stable form; raises ValueError if bad."""
    filterset = FILTERS[listing_type]
    params = QueryDict(query.lstrip('?'), mutable=True)
    params.pop('page', None)
    unknown = sorted(set(params) - set(filterset.base_filters) - {'search'})
    if unknown:
        raise ValueError(unknown)
    form = filterset(data=params, queryset=filterset.Meta.model.objects.none()).form
    if not form.is_valid():
        raise ValueError(sorted(form.errors))
    return _stable_urlencode(params)


def _stable_urlencode(params):
    ordered = QueryDict(mutable=True)
    for key in sorted(params):
        ordered.setlist(key, params.getlist(key))
    return ordered.urlencode()


def matching_listings(saved_search, since):
    """Listings created after `since` that match the saved search, other than the user's own."""
    params = QueryDict(saved_search.query)
    filterset = FILTERS[saved_search.listing_type]
    model = filterset.Meta.model
    # Unpublished (hidden, or species under review) and sold listings are left out, as they are from
    # the marketplace itself.
    queryset = model.objects.filter(PUBLISHED[saved_search.listing_type], created_at__gt=since).exclude(
        status__in=[model.Status.SOLD, model.Status.EXPIRED],
    ).exclude(account=saved_search.account)
    queryset = filterset(data=params, queryset=queryset).qs
    queryset = search.apply(queryset, params.get('search', ''))
    return queryset.order_by('-created_at', '-id')


def send_alert(saved_search, now=None):
    """Alert the owner to the new matches since the last alert, if any. Returns how many listings matched."""
    now = now or timezone.now()
    listings = list(matching_listings(saved_search, saved_search.last_alerted_at).filter(created_at__lte=now))
    saved_search.last_alerted_at = now
    saved_search.save(update_fields=['last_alerted_at'])
    if not listings:
        return 0

    values = {'name': saved_search.name, 'count': len(listings)}

    def build():
        lines = [
            f'- {post.title}' + (f' ({format_money(post.price)})' if post.price is not None else '')
            + f'\n  {settings.FRONTEND_URL}/{PAGE_PATHS[saved_search.listing_type]}/{post.id}'
            for post in listings[:LISTINGS_PER_EMAIL]
        ]
        more = len(listings) - LISTINGS_PER_EMAIL
        body = (
            _('New listings match your saved search "%(name)s":') % values + '\n\n' + '\n'.join(lines)
            + ('\n' + _('…and %(more)s more.') % {'more': more} if more > 0 else '')
            + '\n\n' + _('Manage your saved searches: %(url)s') % {'url': f'{settings.FRONTEND_URL}/saved-searches'}
        )
        subject = ngettext('%(count)s new listing for "%(name)s"', '%(count)s new listings for "%(name)s"', len(listings)) % values
        return subject, body

    notify([saved_search.account], build, link=f'/marketplace?saved={saved_search.pk}')
    return len(listings)


def send_all_alerts():
    """Every saved search, once. Returns (searches checked, alerts made)."""
    now = timezone.now()
    alerts = 0
    searches = SavedSearch.objects.select_related('account').filter(account__is_active=True)
    for saved_search in searches:
        if send_alert(saved_search, now):
            alerts += 1
    return searches.count(), alerts
