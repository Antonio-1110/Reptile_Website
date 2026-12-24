"""
The raw facts that market trends (supply, demand and prices per species) are worked out from. Only
totals are ever meant to leave these tables: nothing here is shown to the public row by row.
"""
from django.db import models

from account.models import Account
from post.models import Species


class ListingType(models.TextChoices):
    LIVE_ANIMAL = 'live_animal', 'Live animal'
    EQUIPMENT = 'equipment', 'Equipment'


class ListingEvent(models.Model):
    """
    Something that happened to a listing: put up, repriced, reserved, sold, deleted, saved or asked
    about. Rows are only ever added, and they outlive the listing: `listing_id` is a plain number rather
    than a foreign key, so deleting a listing (which deletes its favorites and inquiries) keeps its
    history. The listing's details are copied in at the time of the event for the same reason.
    """
    class Kind(models.TextChoices):
        LISTED = 'listed', 'Listed'
        PRICE_CHANGED = 'price_changed', 'Price changed'
        RESERVED = 'reserved', 'Reserved'
        AVAILABLE = 'available', 'Available again'
        SOLD = 'sold', 'Sold'
        # Not renewed in time (post/expiry.py): off the marketplace, probably sold elsewhere or kept.
        EXPIRED = 'expired', 'Expired'
        DELETED = 'deleted', 'Deleted'
        FAVORITED = 'favorited', 'Saved by a buyer'
        INQUIRED = 'inquired', 'Inquiry sent'

    class SellerKind(models.TextChoices):
        HOBBYIST = 'hobbyist', 'Hobbyist'
        COMMERCIAL = 'commercial', 'Commercial'
        PRO = 'pro', 'Pro'
        # The site owner's own stock (settings.MARKET_HOUSE_USERNAMES), kept apart so it can be filtered
        # out: early on it could outweigh everyone else.
        HOUSE = 'house', 'House'

    kind = models.CharField(max_length=20, choices=Kind.choices)
    happened_at = models.DateTimeField(db_index=True)
    listing_type = models.CharField(max_length=20, choices=ListingType.choices)
    listing_id = models.PositiveBigIntegerField()
    species = models.ForeignKey(Species, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    category = models.CharField(max_length=20, blank=True, help_text='Equipment category')
    price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    previous_price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    # What it actually sold for, when the site knows (an auction or buy-now sale); asking prices are in `price`.
    sale_price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    sex = models.CharField(max_length=20, blank=True)
    life_stage = models.CharField(max_length=20, blank=True)
    location = models.CharField(max_length=5, blank=True)
    # Only for counting distinct sellers; never shown.
    seller = models.ForeignKey(Account, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    seller_kind = models.CharField(max_length=20, choices=SellerKind.choices, blank=True)
    # Rebuilt from listings that existed before recording started; their dates are approximate.
    backfilled = models.BooleanField(default=False)
    # Set when the event is about one animal of a clutch listing (post/clutch.py): each animal sold is
    # its own sale, with its own price and sex. The listing's own SOLD event (once the last animal goes)
    # then only marks the listing leaving the market, so sales counts should skip it for such listings.
    clutch_animal_id = models.PositiveBigIntegerField(null=True, blank=True)

    class Meta:
        ordering = ['-happened_at', '-id']
        indexes = [
            models.Index(fields=['listing_type', 'listing_id'], name='market_event_listing'),
            models.Index(fields=['species', 'happened_at'], name='market_event_species_time'),
        ]

    def __str__(self):
        return f'{self.get_kind_display()} · {self.listing_type} #{self.listing_id}'


class ListingDayView(models.Model):
    """How many different visitors opened a listing's page on a day (its owner doesn't count)."""
    listing_type = models.CharField(max_length=20, choices=ListingType.choices)
    listing_id = models.PositiveBigIntegerField()
    species = models.ForeignKey(Species, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    date = models.DateField()
    views = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ['-date', '-id']
        constraints = [
            models.UniqueConstraint(fields=['listing_type', 'listing_id', 'date'], name='one_view_count_per_listing_day'),
        ]


class SearchCondition(models.Model):
    """
    What a marketplace search asks for, boiled down (market/searches.py) so that searches meaning the
    same thing share one row: the species, the animal's description (sex, life stage, morph words) and
    coarse price and region buckets. `species` is empty when the words matched no species; those are
    worth a look, since they show which species or aliases are missing.
    """
    key = models.CharField(max_length=64, unique=True)
    listing_type = models.CharField(max_length=20, choices=ListingType.choices)
    species = models.ForeignKey(Species, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    filters = models.JSONField(default=dict)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self):
        return ', '.join(f'{name}={value}' for name, value in self.filters.items()) or self.listing_type


class SearchDemand(models.Model):
    """
    One searcher asking for one condition on one day, so counting rows counts different people: a
    repeat search is the same row. `searcher` is a keyed hash, never the account itself. For signed-in
    users it's stable, so they can be told apart over months; for signed-out visitors it changes daily,
    so they're counted separately (`signed_in`) and never added to the account numbers.

    Each search also counts toward broader conditions (the same species with fewer filters) as `rollup`
    rows, so a species' total demand is one query even when each exact search is rare.
    """
    class Kind(models.TextChoices):
        SEARCH = 'search', 'Search'
        SAVED = 'saved', 'Saved search'

    condition = models.ForeignKey(SearchCondition, on_delete=models.CASCADE, related_name='demand')
    date = models.DateField()
    searcher = models.CharField(max_length=64)
    signed_in = models.BooleanField()
    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.SEARCH)
    rollup = models.BooleanField(default=False, help_text='Counted because of a narrower search')
    # How many listings the search found (for exact searches): many searchers and no results is unmet demand.
    results = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        ordering = ['-date', '-id']
        constraints = [
            models.UniqueConstraint(fields=['condition', 'date', 'searcher', 'kind'], name='one_demand_per_searcher_day'),
        ]
        indexes = [models.Index(fields=['date'], name='market_demand_date')]
