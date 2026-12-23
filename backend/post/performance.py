"""
How each of a seller's listings is doing (#58): page views over the last 30 days (market.ListingDayView,
distinct visitors a day, the owner not counted), how many people saved it and how many asked about it.
Totals only, never who: buyers who saved a listing aren't named to the seller.
"""
from datetime import timedelta

from django.db.models import Count, Sum
from django.utils import timezone

from market.models import ListingDayView
from market.services import listing_type

from .models import ContactRequest, Favorite, LiveAnimalPost

DAYS = 30


def for_seller(model, account):
    posts = list(model.objects.filter(account=account).values('id', 'title', 'status', 'created_at'))
    ids = [p['id'] for p in posts]
    fk = 'live_animal_post' if model is LiveAnimalPost else 'equipment_post'
    since = timezone.localdate() - timedelta(days=DAYS - 1)
    kind = listing_type(model())
    views = dict(ListingDayView.objects.filter(listing_type=kind, listing_id__in=ids, date__gte=since)
                 .values_list('listing_id').annotate(total=Sum('views')))
    saves = dict(Favorite.objects.filter(**{f'{fk}__in': ids}).values_list(fk).annotate(n=Count('id')))
    inquiries = dict(ContactRequest.objects.filter(**{f'{fk}__in': ids}).values_list(fk).annotate(n=Count('id')))
    return {
        'days': DAYS,
        'results': [{
            'id': p['id'],
            'title': p['title'],
            'status': p['status'],
            'views': views.get(p['id'], 0) or 0,
            'saves': saves.get(p['id'], 0),
            'inquiries': inquiries.get(p['id'], 0),
        } for p in posts],
    }
