"""
The hand-over checklist both sides tick when the animal (or item) changes hands. The ticks and notes
are the shared record if something turns out wrong later; nothing here decides who is right.
"""
from django.utils.translation import gettext_lazy as _

ANIMAL_ITEMS = {
    'alert': _('Active and alert, breathing normally'),
    'body': _('Good body weight, no injuries, burns or stuck shed'),
    'parasites': _('No mites or other parasites seen'),
    'matches_listing': _('Species, sex and morph match the listing'),
    'feeding': _('Feeding history and diet explained'),
    'care_notes': _('Care notes handed over'),
}

EQUIPMENT_ITEMS = {
    'matches_listing': _('Matches the listing and photos'),
    'works': _('Tested and working'),
    'complete': _('All parts and accessories included'),
}


def items_for(deal):
    return EQUIPMENT_ITEMS if deal.is_equipment else ANIMAL_ITEMS


def as_list(deal):
    return [{'key': key, 'label': str(label)} for key, label in items_for(deal).items()]


def clean(deal, keys):
    """The known item keys from what was sent, in checklist order."""
    keys = set(keys or [])
    return [key for key in items_for(deal) if key in keys]
