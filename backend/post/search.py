"""
Marketplace text search: one normaliser, one stored search document per listing, and one way to
match and rank it.

Chinese has no spaces between words, so a word index can't find 球蟒 inside 黃金球蟒. The usual
answer, and what search engines do for CJK text, is to index every pair of neighbouring characters
(球蟒 → 球蟒; 黃金球蟒 → 黃金 金球 球蟒) and look a query up the same way. Latin words are indexed
whole and matched by prefix, so "pas" finds "Pastel".

Each listing stores two token strings, built here whenever it is saved:
- `search_title`: title, species name and every alias, genes (weighted high);
- `search_body`: description (weighted low).

On Postgres those two columns feed a GIN-indexed text vector (see the listing models' Meta), ranked
with ts_rank. SQLite, used for local development, matches the same tokens with LIKE, without ranking.
"""
import re
import unicodedata

from django.contrib.postgres.search import SearchQuery, SearchRank, SearchVector
from django.db import connection
from django.db.models import F, FloatField, Q, TextField, Value
from django.db.models.functions import Concat

# Characters keepers type in simplified Chinese (or the variant form) for words this site indexes in
# traditional form. Not a full converter: just the ones that show up in reptile listings.
VARIANTS = str.maketrans({
    '臺': '台', '龟': '龜', '变': '變', '黄': '黃', '红': '紅', '杂': '雜', '种': '種', '蓝': '藍',
    '绿': '綠', '银': '銀', '鳞': '鱗', '鳄': '鱷', '蜴': '蜴', '纹': '紋', '点': '點', '条': '條',
    '雾': '霧', '亚': '亞', '马': '馬', '达': '達', '尔': '爾', '烟': '煙', '灵': '靈', '双': '雙',
    '异': '異', '缅': '緬', '玉': '玉', '饲': '飼', '饵': '餌', '虫': '蟲', '鼠': '鼠', '箱': '箱',
    '灯': '燈', '温': '溫', '湿': '濕', '垫': '墊', '岁': '歲', '对': '對', '公': '公', '母': '母',
    '宠': '寵', '伞': '傘', '树': '樹', '蛙': '蛙', '蝾': '蠑', '螈': '螈', '贝': '貝', '鬃': '鬃',
    '风': '風', '云': '雲', '彩': '彩', '虹': '虹', '晶': '晶', '钻': '鑽', '粉': '粉', '紫': '紫',
})

_CJK = r'\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff'
_TOKEN = re.compile(rf'[{_CJK}]+|[a-z0-9]+')
_IS_CJK = re.compile(rf'[{_CJK}]')
# Search tokens are kept short: a 30-letter "word" is noise, not a search term.
MAX_LATIN_TOKEN = 30
MAX_QUERY_TOKENS = 12


def normalize(text):
    """Full-width to half-width, lower case, variant characters to the traditional form."""
    text = unicodedata.normalize('NFKC', text or '')
    return text.lower().translate(VARIANTS)


def _cjk_tokens(run):
    if len(run) == 1:
        return [run]
    return [run[i:i + 2] for i in range(len(run) - 1)]


def tokens(text):
    """The index tokens for a piece of text, in order, repeats kept (they're harmless)."""
    result = []
    for part in _TOKEN.findall(normalize(text)):
        if _IS_CJK.match(part):
            # Single characters are indexed too, so a one-character search (蛇) still finds listings.
            result.extend(part)
            if len(part) > 1:
                result.extend(_cjk_tokens(part))
        else:
            result.append(part[:MAX_LATIN_TOKEN])
    return result


def document(*parts):
    return ' '.join(token for part in parts for token in tokens(part))


def query_terms(text):
    """
    What a search box string has to match: a list of (token, is_prefix). Every term must match.
    A Chinese run is split into its character pairs, so 黃金球蟒 needs 黃金, 金球 and 球蟒.
    """
    terms = []
    for part in _TOKEN.findall(normalize(text)):
        if _IS_CJK.match(part):
            terms.extend((token, False) for token in _cjk_tokens(part))
        else:
            terms.append((part[:MAX_LATIN_TOKEN], True))
    seen, unique = set(), []
    for term in terms:
        if term not in seen:
            seen.add(term)
            unique.append(term)
    return unique[:MAX_QUERY_TOKENS]


def listing_document(post, gene_aliases=True):
    """(search_title, search_body) for a listing, from its own fields and its species' names."""
    names = [post.title]
    species = getattr(post, 'species', None)
    if species is not None:
        names.append(species.name)
        names.extend(alias.name for alias in species.aliases.all())
    genetics = getattr(post, 'genetics', '')
    if hasattr(post, 'clutch_animals'):
        # A clutch listing is found by every animal's genes as well as its own.
        from .clutch import genetics_text
        genetics = '/'.join(filter(None, [genetics, genetics_text(post)]))
    if genetics:
        names.append(genetics.replace('/', ' '))
        if gene_aliases:
            names.extend(_gene_aliases(post, genetics))
    category = getattr(post, 'category', None)
    if category:
        names.append(category)
    return document(*names), document(post.description)


def _gene_aliases(post, genetics):
    # Other names for the listing's genes (structured genetics), so 白化 finds "Albino" and back.
    from genetics.lookup import aliases_for
    return aliases_for(getattr(post, 'species_id', None), genetics)


def refresh(queryset):
    """Rebuilds the search document of every listing in `queryset` (after a species or alias change)."""
    model = queryset.model
    for post in queryset.select_related(*(['species'] if hasattr(model, 'species') else [])).iterator():
        title, body = listing_document(post)
        if (title, body) != (post.search_title, post.search_body):
            model.objects.filter(pk=post.pk).update(search_title=title, search_body=body)


def uses_postgres():
    return connection.vendor == 'postgresql'


def search_vector():
    """The indexed expression; it must stay identical to the GIN index in the models' Meta."""
    return SearchVector('search_title', weight='A', config='simple') + SearchVector('search_body', weight='C', config='simple')


def _tsquery(terms):
    parts = []
    for token, is_prefix in terms:
        escaped = token.replace("'", "''")
        parts.append(f"'{escaped}':*" if is_prefix else f"'{escaped}'")
    return ' & '.join(parts)


def apply(queryset, text):
    """Filters `queryset` to listings matching the search box text and annotates `search_rank`."""
    terms = query_terms(text)
    if not terms:
        return queryset
    if uses_postgres():
        query = SearchQuery(_tsquery(terms), search_type='raw', config='simple')
        vector = search_vector()
        return queryset.alias(_search_vector=vector).filter(_search_vector=query).annotate(
            search_rank=SearchRank(vector, query),
        )
    document_text = Concat(Value(' '), F('search_title'), Value(' '), F('search_body'), Value(' '), output_field=TextField())
    condition = Q()
    for token, is_prefix in terms:
        condition &= Q(_search_doc__contains=f' {token}' if is_prefix else f' {token} ')
    return queryset.alias(_search_doc=document_text).filter(condition).annotate(
        search_rank=Value(0.0, output_field=FloatField()),
    )


# --- Suggestions ---------------------------------------------------------------------------------
# The vocabulary (species names and aliases, gene names and aliases) is a few hundred words, so
# matching it in Python is quicker than a database round trip per keystroke, and works on SQLite too.

SUGGESTION_LIMIT = 8
VOCABULARY_CACHE_KEY = 'search:vocabulary'
VOCABULARY_CACHE_SECONDS = 300


def _vocabulary():
    from django.core.cache import cache
    vocabulary = cache.get(VOCABULARY_CACHE_KEY)
    if vocabulary is not None:
        return vocabulary
    from genetics.lookup import gene_vocabulary
    from .models import Species, SpeciesAlias
    vocabulary = []
    for species_id, name in Species.objects.values_list('id', 'name'):
        vocabulary.append({'kind': 'species', 'species_id': species_id, 'name': name, 'label': name})
    for species_id, species_name, alias in SpeciesAlias.objects.values_list('species_id', 'species__name', 'name'):
        vocabulary.append({'kind': 'species', 'species_id': species_id, 'name': species_name, 'label': alias})
    vocabulary.extend(gene_vocabulary())
    for entry in vocabulary:
        entry['key'] = ''.join(_TOKEN.findall(normalize(entry['label'])))
    cache.set(VOCABULARY_CACHE_KEY, vocabulary, VOCABULARY_CACHE_SECONDS)
    return vocabulary


def forget_vocabulary():
    from django.core.cache import cache
    cache.delete(VOCABULARY_CACHE_KEY)


def suggestions(text):
    """
    Type-ahead for the search box: species and genes whose name (or another name) starts with, or
    contains, what was typed; and, when nothing does, the closest spelling ("Did you mean …").
    """
    import difflib
    key = ''.join(_TOKEN.findall(normalize(text)))
    if not key:
        return {'species': [], 'genes': [], 'did_you_mean': None}
    vocabulary = _vocabulary()
    starts = [entry for entry in vocabulary if entry['key'].startswith(key)]
    contains = [entry for entry in vocabulary if key in entry['key'] and not entry['key'].startswith(key)]
    matches = starts + contains
    did_you_mean = None
    if not matches and len(key) >= 3:
        keys = {entry['key']: entry for entry in vocabulary}
        close = difflib.get_close_matches(key, list(keys), n=1, cutoff=0.7)
        if close:
            did_you_mean = keys[close[0]]['label']
            matches = [keys[close[0]]]
    species, genes, seen = [], [], set()
    for entry in matches:
        if entry['kind'] == 'species':
            if ('species', entry['species_id']) in seen:
                continue
            seen.add(('species', entry['species_id']))
            species.append({'id': entry['species_id'], 'name': entry['name'], 'matched': entry['label']})
        else:
            if ('gene', entry['name']) in seen:
                continue
            seen.add(('gene', entry['name']))
            genes.append({'name': entry['name'], 'name_zh': entry.get('name_zh', ''), 'matched': entry['label']})
    return {'species': species[:SUGGESTION_LIMIT], 'genes': genes[:SUGGESTION_LIMIT], 'did_you_mean': did_you_mean}
