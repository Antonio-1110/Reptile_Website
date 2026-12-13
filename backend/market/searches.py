"""
Turns a marketplace query string into a search condition: what the searcher is after, stated the same
way however they phrased or ordered it. "pied female ball python" and "?species=3&sex=0.1&search=pied"
land on the same condition. Only what describes the animal (or item) counts; sorting, paging and
fine-grained filters people tweak a lot are dropped or put into coarse buckets.
"""
import hashlib
import json
from bisect import bisect_left, bisect_right

from django.core.cache import cache

from post import species as species_catalog
from post.models import EquipmentPost, LiveAnimalPost, Species, SpeciesAlias

from .models import ListingType

# Price bands in NT$, by the edges below: a search up to NT$10,000 is "5k-10k", from NT$10,000 "10k-30k".
PRICE_EDGES = [2000, 5000, 10000, 30000]
PRICE_BANDS = ['under-2k', '2k-5k', '5k-10k', '10k-30k', '30k-plus']

REGIONS = {
    'north': {'TPE', 'NWT', 'KEE', 'TYN', 'HSZ', 'HSQ', 'ILA'},
    'central': {'MIA', 'TXG', 'CHA', 'NAN', 'YUN'},
    'south': {'CYI', 'CYQ', 'TNN', 'KHH', 'PIF'},
    'east': {'HUA', 'TTT'},
    'islands': {'PEN', 'KIN', 'LIE'},
}
REGION_OF = {code: region for region, codes in REGIONS.items() for code in codes}

MAX_WORDS = 8
MAX_WORD_LENGTH = 30
SPECIES_NAMES_CACHE_SECONDS = 300

# The broader conditions each search also counts toward (see SearchDemand.rollup).
ROLLUP_FIELDS = {
    ListingType.LIVE_ANIMAL: [('type', 'species', 'sex', 'life_stage'), ('type', 'species')],
    ListingType.EQUIPMENT: [('type', 'category')],
}


def _species_names():
    """{normalized name or alias: species id}, for spotting a species inside search words."""
    names = cache.get('market:species-names')
    if names is None:
        names = {species_catalog.normalize(name): pk for pk, name in Species.objects.values_list('pk', 'name')}
        for name, pk in SpeciesAlias.objects.values_list('name', 'species_id'):
            names.setdefault(species_catalog.normalize(name), pk)
        names.pop('', None)
        cache.set('market:species-names', names, SPECIES_NAMES_CACHE_SECONDS)
    return names


def split_species(text):
    """
    (species id or None, the other words) for free search text. The longest species name or alias wins,
    whether it spans several words ("ball python") or sits inside one, as Chinese words run together
    ("白化球蟒" is albino + ball python).
    """
    words = [word for word in (species_catalog.normalize(part) for part in text.split()) if word]
    names = _species_names()
    best = None  # (length of the matched name, first word, word after the last, leftover of a split word)
    for start in range(len(words)):
        joined = ''
        for end in range(start, len(words)):
            joined += words[end]
            if joined in names and (best is None or len(joined) > best[0]):
                best = (len(joined), start, end + 1, '', names[joined])
    for index, word in enumerate(words):
        for name, pk in names.items():
            if len(name) < len(word) and name in word and (best is None or len(name) > best[0]):
                best = (len(name), index, index + 1, word.replace(name, '', 1), pk)
    if best is None:
        return None, words
    _, start, end, leftover, pk = best
    rest = words[:start] + ([leftover] if leftover else []) + words[end:]
    return pk, rest


def _choices(params, name, allowed):
    values = {value.strip() for value in params.get(name, '').split(',')}
    return sorted(values & allowed)


def _number(params, name):
    try:
        value = float(params[name])
    except (KeyError, TypeError, ValueError):
        return None
    return value if value >= 0 else None


def _price_band(params):
    # The upper limit says most about a budget; a lower limit alone is a band too ("over 10k").
    price_max, price_min = _number(params, 'price_max'), _number(params, 'price_min')
    if price_max is not None:
        return PRICE_BANDS[bisect_left(PRICE_EDGES, price_max)]
    if price_min:
        return PRICE_BANDS[bisect_right(PRICE_EDGES, price_min)]
    return None


def _species_id(params):
    raw = params.get('species', '')
    if raw.isdigit() and Species.objects.filter(pk=raw).exists():
        return int(raw)
    if params.get('species_name'):
        species = species_catalog.find_species(params['species_name'])
        return species.pk if species else None
    return None


def condition_from_query(listing_type, params):
    """
    The condition (a dict) a listing query asks for, or None when it asks for nothing in particular
    (the plain marketplace, sorted any way). `params` is a QueryDict or dict of the query string.
    """
    condition = {}
    words = []
    if listing_type == ListingType.LIVE_ANIMAL:
        species_id = _species_id(params)
        text_species, words = split_species(params.get('search', ''))
        condition['species'] = species_id or text_species
        condition['sex'] = _choices(params, 'sex', set(LiveAnimalPost.SexChoices.values))
        condition['life_stage'] = _choices(params, 'life_stage', set(LiveAnimalPost.LifeStageChoices.values))
        words += [species_catalog.normalize(gene) for gene in params.get('genes', '').split(',')]
    else:
        condition['category'] = _choices(params, 'category', set(EquipmentPost.CategoryChoices.values))
        condition['condition'] = _choices(params, 'condition', {str(value) for value in EquipmentPost.ConditionChoices.values})
        words = [species_catalog.normalize(part) for part in params.get('search', '').split()]
    condition['words'] = sorted({word[:MAX_WORD_LENGTH] for word in words if word})[:MAX_WORDS]
    condition['price'] = _price_band(params)
    condition['regions'] = sorted({REGION_OF[code] for code in _choices(params, 'location', set(REGION_OF))})
    condition = {name: value for name, value in condition.items() if value}
    if not condition:
        return None
    return {'type': listing_type, **condition}


def rollups(condition):
    """The broader conditions `condition` also counts toward (excluding itself)."""
    broader = []
    for fields in ROLLUP_FIELDS[condition['type']]:
        parent = {name: condition[name] for name in fields if name in condition}
        if len(parent) > 1 and parent != condition and parent not in broader:
            broader.append(parent)
    return broader


def condition_key(condition):
    canonical = json.dumps(condition, sort_keys=True, separators=(',', ':'), ensure_ascii=False)
    return hashlib.sha256(canonical.encode()).hexdigest()
