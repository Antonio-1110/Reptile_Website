"""
Recording market facts (market/models.py). Everything here is best effort: a statistic that fails to
save is logged and dropped, and never stops the listing save, inquiry or search that triggered it.
"""
import logging
import re
from datetime import datetime, time, timedelta

from django.conf import settings
from django.core.cache import cache
from django.db import IntegrityError, transaction
from django.db.models import F
from django.http import QueryDict
from django.utils import timezone
from django.utils.crypto import salted_hmac
from rest_framework.throttling import BaseThrottle

from post.models import LiveAnimalPost

from . import searches
from .models import ListingDayView, ListingEvent, ListingType, SearchCondition, SearchDemand

logger = logging.getLogger(__name__)

# Crawlers open every listing page and run every search; they'd swamp real interest.
BOT_AGENT = re.compile(r'bot|crawl|spider|slurp|preview|monitor|headless|curl|wget|python-requests', re.IGNORECASE)


def best_effort(function):
    def wrapper(*args, **kwargs):
        try:
            # A savepoint, so a failed write doesn't break the transaction it happens inside.
            with transaction.atomic():
                return function(*args, **kwargs)
        except Exception:  # noqa: BLE001 - statistics must never break the action that caused them
            logger.exception('Could not record a market statistic')
            return None
    wrapper.__name__ = function.__name__
    wrapper.__doc__ = function.__doc__
    return wrapper


def listing_type(post):
    return ListingType.LIVE_ANIMAL if isinstance(post, LiveAnimalPost) else ListingType.EQUIPMENT


def seller_kind(account):
    if account is None:
        return ''
    if account.username in settings.MARKET_HOUSE_USERNAMES:
        return ListingEvent.SellerKind.HOUSE
    return account.plan  # 'hobbyist', 'commercial' or 'pro'


def is_published(post):
    if post.is_hidden:
        return False
    if not isinstance(post, LiveAnimalPost):
        return True
    return post.species_id is not None and post.permit_status in ('', 'approved')


@best_effort
def record_listing_event(post, kind, *, previous_price=None, when=None, keep_links=True, backfilled=False,
                         clutch_animal_id=None, **overrides):
    """
    Add an event for `post`, copying in its details as they are now. `keep_links=False` leaves out the
    seller and species: a delete can be part of deleting that account or species, and a row pointing at
    a row being deleted would fail the whole delete. The listing's earlier events still have them.
    An event about one animal of a clutch listing passes `clutch_animal_id` and that animal's `price`
    and `sex` as overrides.
    """
    is_live = isinstance(post, LiveAnimalPost)
    return ListingEvent.objects.create(
        kind=kind,
        happened_at=when or timezone.now(),
        listing_type=listing_type(post),
        listing_id=post.pk,
        species_id=post.species_id if is_live and keep_links else None,
        category='' if is_live else post.category,
        # A free adoption isn't an asking price; counting it as NT$0 would drag the species' prices down.
        price=None if getattr(post, 'is_rehoming', False) else overrides.get('price', post.price),
        previous_price=previous_price,
        sex=overrides.get('sex', post.sex if is_live else ''),
        life_stage=post.life_stage if is_live else '',
        location=post.location,
        seller_id=post.account_id if keep_links else None,
        seller_kind=seller_kind(post.account) if keep_links else '',
        backfilled=backfilled,
        clutch_animal_id=clutch_animal_id,
    )


@best_effort
def record_sale_price(post, amount):
    """The site knows what `post` sold for (an auction or buy-now sale): put it on its latest sale."""
    event = ListingEvent.objects.filter(
        listing_type=listing_type(post), listing_id=post.pk, kind=ListingEvent.Kind.SOLD,
    ).order_by('-happened_at', '-id').first()
    if event and amount is not None:
        event.sale_price = amount
        event.save(update_fields=['sale_price'])


@best_effort
def species_resolved(listing_ids, species):
    """Listings that waited on a species review now have one: their earlier events get it too."""
    ListingEvent.objects.filter(
        listing_type=ListingType.LIVE_ANIMAL, listing_id__in=listing_ids, species__isnull=True,
    ).exclude(kind=ListingEvent.Kind.DELETED).update(species=species)


# --- Visitors --------------------------------------------------------------------------------------

def _user_agent(request):
    return request.META.get('HTTP_USER_AGENT', '')


def is_bot(request):
    agent = _user_agent(request)
    return not agent or bool(BOT_AGENT.search(agent))


def visitor_id(request, today):
    """
    A keyed hash standing for whoever made the request. For a signed-in user it's the same every day;
    for anyone else it's built from their IP address and browser and changes daily, so it can't follow a
    visitor from one day to the next. Neither can be turned back into the account or the IP address.
    """
    if request.user.is_authenticated:
        return account_visitor_id(request.user)
    value = f'visitor:{today.isoformat()}:{BaseThrottle().get_ident(request)}:{_user_agent(request)}'
    return salted_hmac('market.visitor', value, algorithm='sha256').hexdigest()


def account_visitor_id(account):
    return salted_hmac('market.visitor', f'account:{account.pk}', algorithm='sha256').hexdigest()


def _seconds_left_today():
    now = timezone.localtime()
    midnight = timezone.make_aware(datetime.combine(now.date() + timedelta(days=1), time.min))
    return max(int((midnight - now).total_seconds()), 1)


# --- Views -----------------------------------------------------------------------------------------

@best_effort
def record_view(request, post):
    """Count a visit to `post`'s page, once per visitor a day. The owner's own visits don't count."""
    if not is_published(post) or is_bot(request):
        return
    if request.user.is_authenticated and request.user.pk == post.account_id:
        return
    today = timezone.localdate()
    kind = listing_type(post)
    # The "seen today" marks live in the cache: with several workers and no shared cache (issue #46) a
    # visitor may now and then be counted twice. Close enough for trends, and no visitor rows are kept.
    seen = f'market:view:{kind}:{post.pk}:{visitor_id(request, today)}'
    if not cache.add(seen, True, _seconds_left_today()):
        return
    lookup = {'listing_type': kind, 'listing_id': post.pk, 'date': today}
    if ListingDayView.objects.filter(**lookup).update(views=F('views') + 1):
        return
    try:
        with transaction.atomic():
            ListingDayView.objects.create(**lookup, species_id=getattr(post, 'species_id', None), views=1)
    except IntegrityError:  # another request made today's row first
        ListingDayView.objects.filter(**lookup).update(views=F('views') + 1)


# --- Searches --------------------------------------------------------------------------------------

def _condition_row(condition):
    row, _ = SearchCondition.objects.get_or_create(
        key=searches.condition_key(condition),
        defaults={
            'listing_type': condition['type'],
            'species_id': condition.get('species'),
            'filters': {name: value for name, value in condition.items() if name != 'type'},
        },
    )
    return row


def _add_demand(condition, *, searcher, signed_in, kind, results, today):
    exact = _condition_row(condition)
    rows = [(exact, False, results)] + [(_condition_row(parent), True, None) for parent in searches.rollups(condition)]
    for row, rollup, found in rows:
        demand, created = SearchDemand.objects.get_or_create(
            condition=row, date=today, searcher=searcher, kind=kind,
            defaults={'signed_in': signed_in, 'rollup': rollup, 'results': found},
        )
        if created:
            continue
        changes = {}
        if not rollup and demand.rollup:  # they also searched for exactly this
            changes['rollup'] = False
        if not rollup and found is not None and demand.results != found:
            changes['results'] = found
        if changes:
            SearchDemand.objects.filter(pk=demand.pk).update(**changes)


@best_effort
def record_search(request, kind, results):
    """
    Note the condition a marketplace search asked for (page 1 only; scrolling for more isn't a new
    search). A seller's page lists their own listings and isn't demand, so it isn't counted.
    """
    params = request.query_params
    if params.get('page', '1') != '1' or 'seller' in params or is_bot(request):
        return
    condition = searches.condition_from_query(kind, params)
    if condition is None:
        return
    today = timezone.localdate()
    _add_demand(
        condition, searcher=visitor_id(request, today), signed_in=request.user.is_authenticated,
        kind=SearchDemand.Kind.SEARCH, results=results, today=today,
    )


@best_effort
def record_saved_search(saved_search, when=None):
    """A saved search is demand too, and a stronger sign: they asked to be told about new matches."""
    condition = searches.condition_from_query(saved_search.listing_type, QueryDict(saved_search.query))
    if condition is None:
        return
    _add_demand(
        condition, searcher=account_visitor_id(saved_search.account), signed_in=True,
        kind=SearchDemand.Kind.SAVED, results=None, today=timezone.localdate(when),
    )
