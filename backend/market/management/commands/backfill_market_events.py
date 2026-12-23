"""
Rebuilds market history for what existed before recording started: a "listed" event for each listing
(dated when it was created), its current reserved/sold state (dated its last edit, the best guess
there is), its saves and inquiries, and saved searches as demand. Listings that already have events
are skipped, so running it twice adds nothing.
"""
from django.core.management.base import BaseCommand
from django.db import transaction

from market import services
from market.models import ListingEvent
from post.models import ContactRequest, EquipmentPost, Favorite, LiveAnimalPost, SavedSearch

STATUS_EVENTS = {'reserved': ListingEvent.Kind.RESERVED, 'sold': ListingEvent.Kind.SOLD}


class Command(BaseCommand):
    help = 'Create market events for listings, saves, inquiries and saved searches from before market statistics existed.'

    @transaction.atomic
    def handle(self, *args, **options):
        listings = 0
        for model, field in ((LiveAnimalPost, 'live_animal_post'), (EquipmentPost, 'equipment_post')):
            kind = services.listing_type(model())
            recorded = set(ListingEvent.objects.filter(listing_type=kind).values_list('listing_id', flat=True))
            for post in model.objects.select_related('account').exclude(pk__in=recorded).iterator():
                listings += 1
                services.record_listing_event(post, ListingEvent.Kind.LISTED, when=post.created_at, backfilled=True)
                for model_of_interest, event in ((Favorite, ListingEvent.Kind.FAVORITED), (ContactRequest, ListingEvent.Kind.INQUIRED)):
                    for created_at in model_of_interest.objects.filter(**{field: post}).values_list('created_at', flat=True):
                        services.record_listing_event(post, event, when=created_at, backfilled=True)
                if post.status in STATUS_EVENTS:
                    services.record_listing_event(post, STATUS_EVENTS[post.status], when=post.updated_at, backfilled=True)

        # Demand rows are one per searcher, condition and day, so repeating these is harmless.
        saved = 0
        for saved_search in SavedSearch.objects.select_related('account').iterator():
            services.record_saved_search(saved_search, when=saved_search.created_at)
            saved += 1
        self.stdout.write(self.style.SUCCESS(f'Backfilled {listings} listings and {saved} saved searches.'))
