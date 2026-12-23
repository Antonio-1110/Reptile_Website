"""
Reading the gene names typed on listings against the gene catalog: which genes a listing's genetics
text names, and every name each of them goes by (for search). Cached per species, since the catalog
changes rarely and listings are saved often.
"""
import re

from django.core.cache import cache

CACHE_SECONDS = 300
# Words keepers put around a gene name that aren't part of it: "het Pied", "66% het Clown", "pos het".
QUALIFIERS = re.compile(r'\d+(?:\.\d+)?\s*%|\b(?:possible|poss?|het|hets|visual|dh|double|triple)\b', re.IGNORECASE)


def _key(text):
    from post.search import normalize
    return re.sub(r'[\W_]+', '', normalize(text))


def _species_map(species_id):
    """{normalized name or alias: [all names of that gene]} for one species."""
    cache_key = f'genetics:species:{species_id}'
    mapping = cache.get(cache_key)
    if mapping is not None:
        return mapping
    from .models import Gene
    mapping = {}
    for gene in Gene.objects.filter(species_id=species_id).prefetch_related('aliases'):
        names = [gene.name, *(alias.name for alias in gene.aliases.all())]
        if gene.super_form:
            names.append(gene.super_form)
        for name in names:
            mapping[_key(name)] = names
    cache.set(cache_key, mapping, CACHE_SECONDS)
    return mapping


def forget(species_id=None):
    if species_id is not None:
        cache.delete(f'genetics:species:{species_id}')
    cache.delete('genetics:vocabulary')


def split_genetics(text):
    """'Pastel/66% het Pied, Clown' -> ['Pastel', 'Pied', 'Clown'] (qualifiers removed)."""
    parts = re.split(r'[/,，、;+\n]+', text or '')
    return [cleaned for cleaned in (' '.join(QUALIFIERS.sub(' ', part).split()) for part in parts) if cleaned]


def aliases_for(species_id, genetics):
    """Every other name of the catalog genes named in a listing's genetics text."""
    if not species_id or not genetics:
        return []
    mapping = _species_map(species_id)
    names = []
    for part in split_genetics(genetics):
        names.extend(mapping.get(_key(part), []))
    return names


def gene_vocabulary():
    """Entries for search suggestions: each gene name and alias, labelled with the gene's main name."""
    vocabulary = cache.get('genetics:vocabulary')
    if vocabulary is not None:
        return vocabulary
    from .models import Gene, GeneAlias
    vocabulary = [{'kind': 'gene', 'name': name, 'label': name} for name in Gene.objects.values_list('name', flat=True).distinct()]
    vocabulary += [
        {'kind': 'gene', 'name': gene_name, 'label': alias}
        for gene_name, alias in GeneAlias.objects.values_list('gene__name', 'name').distinct()
    ]
    cache.set('genetics:vocabulary', vocabulary, CACHE_SECONDS)
    return vocabulary
