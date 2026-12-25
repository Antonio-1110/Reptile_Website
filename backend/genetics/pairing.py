"""
The pairing calculator (issue #50): the odds of each offspring outcome from two parents' genes.

Each gene (or group of allelic genes) is one locus. A parent's state at a locus is a probability
distribution over the two copies it carries; a "66% possible het" is 66% het and 34% not. Every
parent passes on one of its two copies at random, loci are assumed to be inherited independently
(true for almost every morph keepers combine; linked genes are rare and noted per gene), and the
outcomes of all loci are multiplied together. The odds are exact fractions, shown as percentages.

Line-bred traits don't follow simple odds, so they're listed separately as "may pass on".
"""
from collections import defaultdict
from fractions import Fraction
from itertools import product

from django.utils.translation import gettext as _

from .models import Gene, display_name, display_notes, display_two_copy_name

NORMAL = ''  # the wild-type copy
MAX_GENES_PER_PARENT = 8
MAX_OUTCOMES = 64

# States a parent can be given for a gene, per inheritance.
STATES = {
    Gene.Inheritance.RECESSIVE: {'visual', 'het', 'possible_het'},
    Gene.Inheritance.INCOMPLETE_DOMINANT: {'single', 'super'},
    Gene.Inheritance.DOMINANT: {'single', 'super'},
    Gene.Inheritance.LINE_BRED: {'visual'},
}


class PairingError(ValueError):
    pass


def _locus(gene):
    return f'group:{gene.species_id}:{gene.allele_group}' if gene.allele_group else f'gene:{gene.pk}'


def _parent_loci(entries, genes):
    """
    {locus: {(copy_a, copy_b): probability}} for one parent; copies are gene ids or NORMAL. Line-bred
    genes are returned separately.
    """
    loci, line_bred = {}, []
    for entry in entries:
        gene = genes[entry['gene']]
        state = entry['state']
        if state not in STATES[gene.inheritance]:
            raise PairingError(_('"%(state)s" is not a state for %(gene)s.') % {'state': state, 'gene': display_name(gene)})
        if gene.inheritance == Gene.Inheritance.LINE_BRED:
            line_bred.append(gene)
            continue
        if state == 'possible_het':
            chance = Fraction(str(entry.get('chance', 0.5)))
            if not 0 < chance < 1:
                raise PairingError(_('A possible het chance must be between 0 and 1.'))
            options = {(gene.pk, NORMAL): chance, (NORMAL, NORMAL): 1 - chance}
        elif state in ('visual', 'super'):
            options = {(gene.pk, gene.pk): Fraction(1)}
        else:  # het or single
            options = {(gene.pk, NORMAL): Fraction(1)}
        locus = _locus(gene)
        if locus in loci:
            # Two genes of one allele group: the animal carries one copy of each (Mojave + Lesser).
            first = next(iter(loci[locus]))
            if len(loci[locus]) != 1 or first[1] != NORMAL or (gene.pk, NORMAL) not in options:
                raise PairingError(_('%(gene)s is a version of the same gene as another one picked; an animal carries at most two.') % {'gene': display_name(gene)})
            loci[locus] = {(first[0], gene.pk): Fraction(1)}
        else:
            loci[locus] = options
    return loci, line_bred


def _gametes(distribution):
    """The copy a parent passes on, with its probability."""
    passed = defaultdict(Fraction)
    for (a, b), chance in distribution.items():
        passed[a] += chance / 2
        passed[b] += chance / 2
    return passed


def _describe(copies, genes):
    """(visual names, het names) for one locus' two copies."""
    a, b = sorted(copies, key=str)
    if a == NORMAL and b == NORMAL:
        return [], []
    if a == NORMAL or b == NORMAL:
        gene = genes[b if a == NORMAL else a]
        if gene.inheritance == Gene.Inheritance.RECESSIVE:
            return [], [display_name(gene)]
        return [display_name(gene)], []
    if a == b:
        gene = genes[a]
        return [display_two_copy_name(gene)], []
    # Two different alleles of one group: both show (recessive ones only when the other is too).
    first, second = genes[a], genes[b]
    visual, het = [], []
    for gene in (first, second):
        (het if gene.inheritance == Gene.Inheritance.RECESSIVE else visual).append(display_name(gene))
    if len(visual) == 2:
        # Allelic incomplete dominants with a shared two-copy form (Mojave + Lesser = Blue-eyed Leucistic).
        if first.super_form and first.super_form == second.super_form:
            return [display_two_copy_name(first)], []
        return [f'{visual[0]} {visual[1]}'], []
    return visual, het


def calculate(species, parent_a, parent_b):
    """
    `parent_a` / `parent_b`: lists of {'gene': id, 'state': ..., 'chance': 0.5|0.66 for possible_het}.
    Returns {'outcomes': [{'chance', 'fraction', 'visual', 'het': [{'gene', 'chance'}]}], 'line_bred', 'notes'}.
    """
    if len(parent_a) > MAX_GENES_PER_PARENT or len(parent_b) > MAX_GENES_PER_PARENT:
        raise PairingError(_('Pick at most %(count)s genes per parent.') % {'count': MAX_GENES_PER_PARENT})
    ids = {entry['gene'] for entry in [*parent_a, *parent_b]}
    genes = {gene.pk: gene for gene in Gene.objects.filter(pk__in=ids, species=species)}
    if len(genes) != len(ids):
        raise PairingError(_('Every gene must belong to the chosen species.'))
    loci_a, line_a = _parent_loci(parent_a, genes)
    loci_b, line_b = _parent_loci(parent_b, genes)

    per_locus = []
    for locus in sorted(set(loci_a) | set(loci_b)):
        normal = {(NORMAL, NORMAL): Fraction(1)}
        from_a = _gametes(loci_a.get(locus, normal))
        from_b = _gametes(loci_b.get(locus, normal))
        outcomes = defaultdict(Fraction)
        for (copy_a, chance_a), (copy_b, chance_b) in product(from_a.items(), from_b.items()):
            outcomes[tuple(sorted((copy_a, copy_b), key=str))] += chance_a * chance_b
        per_locus.append(outcomes)

    combined = defaultdict(Fraction)
    for combo in product(*(outcomes.items() for outcomes in per_locus)):
        chance = Fraction(1)
        visual, het = [], []
        for copies, locus_chance in combo:
            chance *= locus_chance
            shown, carried = _describe(copies, genes)
            visual += shown
            het += carried
        combined[(tuple(sorted(visual)), tuple(sorted(het)))] += chance

    # Keepers read odds by look: babies that look the same are one outcome, and the recessive genes
    # they may carry are given as the chance of carrying them ("66% het Pied").
    by_look = defaultdict(lambda: {'chance': Fraction(0), 'het': defaultdict(Fraction)})
    for (visual, het), chance in combined.items():
        group = by_look[visual]
        group['chance'] += chance
        for name in het:
            group['het'][name] += chance
    ranked = sorted(by_look.items(), key=lambda item: (-item[1]['chance'], item[0]))
    outcomes = [
        {
            'chance': float(group['chance']),
            'fraction': f"{group['chance'].numerator}/{group['chance'].denominator}",
            'visual': list(visual),
            'het': [{'gene': name, 'chance': float(carried / group['chance'])} for name, carried in sorted(group['het'].items())],
        }
        for visual, group in ranked[:MAX_OUTCOMES]
    ]
    notes = sorted({note for note in map(display_notes, genes.values()) if note})
    line_bred = sorted({display_name(gene) for gene in [*line_a, *line_b]})
    return {'outcomes': outcomes, 'more_outcomes': max(0, len(ranked) - MAX_OUTCOMES), 'line_bred': line_bred, 'notes': notes}
