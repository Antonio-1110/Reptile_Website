"""
Family trees and how closely two animals are related. Parents are links between passports, so the
tree is as deep as the breeders' records go. Relatedness is the kinship coefficient: the chance that a
gene in their offspring has two copies from the same ancestor (the offspring's inbreeding). Parent and
child or full siblings give 25%, half siblings 12.5%, first cousins 6.25%.
"""
from functools import lru_cache

from django.db.models import Q

from .models import Passport

# Generations shown above the animal on its page: parents, grandparents, great-grandparents.
TREE_GENERATIONS = 3
# Generations searched for shared ancestors. Records rarely go deeper, and each one halves the effect.
KINSHIP_GENERATIONS = 8

TOO_CLOSE = 0.25
CLOSE = 0.125
SOME = 0.0625


def _visible(viewer):
    visible = Q(is_public=True, owner__is_active=True)
    if viewer is not None:
        visible |= Q(owner_id=viewer.pk)
    return visible


def _node(passport, viewer, depth):
    """One animal and its parents, `depth` generations up."""
    if passport is None:
        return None
    if not (passport.owner_id == (viewer.pk if viewer else None) or (passport.is_public and passport.owner.is_active)):
        return {'private': True}
    node = {
        'code': passport.code, 'name': passport.name, 'sex': passport.sex, 'genetics': passport.genetics,
        'hatch_date': passport.hatch_date,
    }
    if depth > 0:
        node['sire'] = _node(passport.sire, viewer, depth - 1) or ({'note': passport.sire_note} if passport.sire_note else None)
        node['dam'] = _node(passport.dam, viewer, depth - 1) or ({'note': passport.dam_note} if passport.dam_note else None)
    return node


def family_tree(passport, viewer=None, generations=TREE_GENERATIONS):
    # Two queries per generation at most: load the ancestors first, then walk them in memory.
    _load_ancestors([passport], generations)
    return _node(passport, viewer, generations)


def _load_ancestors(passports, generations):
    level = list(passports)
    for _generation in range(generations):
        parent_ids = {pid for p in level for pid in (p.sire_id, p.dam_id) if pid}
        if not parent_ids:
            return
        parents = {p.pk: p for p in Passport.objects.filter(pk__in=parent_ids).select_related('owner')}
        for p in level:
            # Fill Django's relation cache so p.sire / p.dam don't query again.
            if p.sire_id:
                Passport.sire.field.set_cached_value(p, parents.get(p.sire_id))
            if p.dam_id:
                Passport.dam.field.set_cached_value(p, parents.get(p.dam_id))
        level = list(parents.values())


def _pedigree(passports):
    """{pk: (sire_pk, dam_pk)} for the given animals and their ancestors."""
    table = {}
    frontier = {p.pk for p in passports}
    for _generation in range(KINSHIP_GENERATIONS + 1):
        rows = Passport.objects.filter(pk__in=frontier - set(table)).values_list('pk', 'sire_id', 'dam_id')
        frontier = set()
        for pk, sire, dam in rows:
            table[pk] = (sire, dam)
            frontier.update(pid for pid in (sire, dam) if pid and pid not in table)
        if not frontier:
            break
    return table


def kinship(a, b):
    """Kinship coefficient of two passports (0 to 0.5+), from the recorded parents only."""
    table = _pedigree([a, b])

    @lru_cache(maxsize=None)
    def ancestors(pk):
        sire, dam = table.get(pk, (None, None))
        found = set()
        for parent in (sire, dam):
            if parent:
                found |= {parent} | ancestors(parent)
        return frozenset(found)

    @lru_cache(maxsize=None)
    def coefficient(x, y, depth):
        if not x or not y or depth > KINSHIP_GENERATIONS * 2:
            return 0.0
        if x == y:
            sire, dam = table.get(x, (None, None))
            return 0.5 * (1 + coefficient(sire, dam, depth + 1))
        # Step up from the animal that isn't an ancestor of the other.
        if x in ancestors(y):
            x, y = y, x
        sire, dam = table.get(x, (None, None))
        return 0.5 * (coefficient(sire, y, depth + 1) + coefficient(dam, y, depth + 1))

    return coefficient(a.pk, b.pk, 0)


def relation(a, b):
    """A plain name for the closest relation, when it's a simple one."""
    if a.pk in (b.sire_id, b.dam_id) or b.pk in (a.sire_id, a.dam_id):
        return 'parent'
    shared = {a.sire_id, a.dam_id} & {b.sire_id, b.dam_id} - {None}
    if a.sire_id and a.dam_id and {a.sire_id, a.dam_id} == {b.sire_id, b.dam_id}:
        return 'full_siblings'
    if shared:
        return 'half_siblings'
    return None


def level(value):
    if value >= TOO_CLOSE:
        return 'too_close'
    if value >= CLOSE:
        return 'close'
    if value >= SOME:
        return 'some'
    return 'ok'


def shared_ancestors(a, b, viewer):
    """The ancestors both animals have, that the viewer may see (closest first, at most 10)."""
    table = _pedigree([a, b])

    def ancestors(pk):
        found, frontier, depth = {}, [pk], 0
        while frontier and depth < KINSHIP_GENERATIONS:
            depth += 1
            nxt = []
            for item in frontier:
                for parent in table.get(item, (None, None)):
                    if parent and parent not in found:
                        found[parent] = depth
                        nxt.append(parent)
            frontier = nxt
        return found

    left, right = ancestors(a.pk), ancestors(b.pk)
    common = {pk: left[pk] + right[pk] for pk in set(left) & set(right)}
    if a.pk in right:
        common[a.pk] = right[a.pk]
    if b.pk in left:
        common[b.pk] = left[b.pk]
    passports = Passport.objects.filter(pk__in=common).filter(_visible(viewer))
    ordered = sorted(passports, key=lambda p: (common[p.pk], p.pk))
    hidden = len(common) - len(ordered)
    return [{'code': p.code, 'name': p.name, 'sex': p.sex} for p in ordered[:10]], hidden
