"""
A seller's sales record: what sold, when and for how much, as a table and a spreadsheet.

Built from the seller's own listings as they are now: each sold listing is a row, and each sold animal of
a clutch listing is its own row. The date and the sale price come from the market app's SOLD events (the
price is there when an auction settled it or the seller typed what it went for); a listing sold before
those were recorded falls back to when it last changed. A listing the seller deleted drops out.
"""
import csv
import io
from decimal import Decimal

from django.utils import timezone
from django.utils.translation import gettext as _

from market.models import ListingEvent
from post.models import BasePost, ClutchAnimal, EquipmentPost, LiveAnimalPost


def _money(value):
    return None if value is None else str(value)


def rows_for(account):
    sold = BasePost.Status.SOLD
    events = {}
    for event in ListingEvent.objects.filter(seller=account, kind=ListingEvent.Kind.SOLD).order_by('happened_at', 'id'):
        # Later events win: a listing sold, put back on sale and sold again keeps its last sale.
        events[(event.listing_type, event.listing_id, event.clutch_animal_id)] = event

    rows = []

    def add(kind, post, sold_at, *, label='', genetics='', sex='', price=None, event=None, animal_id=None):
        rows.append({
            'type': kind,
            'listing_id': post.pk,
            'animal_id': animal_id,
            'title': post.title,
            'label': label,
            'species': getattr(getattr(post, 'species', None), 'name', '') or '',
            'genetics': genetics,
            'sex': sex,
            'asking_price': _money(price),
            'sale_price': _money(event.sale_price if event else None),
            'sold_at': event.happened_at if event else sold_at,
        })

    animals = LiveAnimalPost.objects.filter(account=account).select_related('species').prefetch_related('clutch_animals')
    for post in animals:
        clutch = list(post.clutch_animals.all())
        if clutch:
            for animal in clutch:
                if animal.status == sold:
                    add('live_animal', post, post.updated_at, label=str(animal), genetics=animal.genetics, sex=animal.sex,
                        price=animal.price, event=events.get(('live_animal', post.pk, animal.pk)), animal_id=animal.pk)
        elif post.status == sold:
            add('live_animal', post, post.updated_at, genetics=post.genetics, sex=post.sex, price=post.price,
                event=events.get(('live_animal', post.pk, None)))
    for post in EquipmentPost.objects.filter(account=account, status=sold):
        add('equipment', post, post.updated_at, price=post.price, event=events.get(('equipment', post.pk, None)))
    rows.sort(key=lambda row: row['sold_at'], reverse=True)
    return rows


def summary(rows):
    priced = [row for row in rows if row['sale_price'] is not None]
    return {
        'count': len(rows),
        'priced_count': len(priced),
        'sale_total': str(sum((Decimal(row['sale_price']) for row in priced), Decimal('0'))),
    }


SEX_LABELS = {'1.0': '1.0', '0.1': '0.1', 'unsexed': '0.0.1'}


def as_csv(rows):
    """The rows as CSV text with a byte-order mark, which Excel needs to read Chinese titles correctly."""
    buffer = io.StringIO()
    buffer.write('\ufeff')
    writer = csv.writer(buffer)
    writer.writerow([
        _('Sold on'), _('Listing'), _('Animal'), _('Type'), _('Species'), _('Morph'), _('Sex'),
        _('Asking price (NT$)'), _('Sold for (NT$)'), _('Listing number'),
    ])
    for row in rows:
        writer.writerow([
            timezone.localtime(row['sold_at']).date().isoformat(),
            _safe(row['title']), _safe(row['label']),
            _('Live animal') if row['type'] == 'live_animal' else _('Equipment'),
            _safe(row['species']), _safe(row['genetics']), SEX_LABELS.get(row['sex'], ''),
            row['asking_price'] or '', row['sale_price'] or '', row['listing_id'],
        ])
    return buffer.getvalue()


def _safe(text):
    # A cell starting with = + - or @ runs as a formula in a spreadsheet (a tab or carriage return first
    # can too, in some); a leading quote keeps it text.
    text = text or ''
    return f"'{text}" if text[:1] in ('=', '+', '-', '@', '\t', '\r') else text
