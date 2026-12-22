"""
A starting gene catalog for the species most traded in Taiwan. Staff add more (and more names) in
the admin. Allele groups mark genes that are versions of one gene: Mojave, Lesser and Butter in ball
pythons give a Blue-eyed Leucistic when combined, which the calculator shows as both names.
Only Chinese names in common use are added; staff can add others.
"""
from django.db import migrations

R, I, D, L = 'recessive', 'incomplete_dominant', 'dominant', 'line_bred'

# species name: [(gene, inheritance, super form, allele group, aliases, notes)]
CATALOG = {
    'Ball Pythons': [
        ('Pastel', I, 'Super Pastel', '', [], ''),
        ('Mojave', I, 'Blue-eyed Leucistic', 'bel', [], ''),
        ('Lesser', I, 'Blue-eyed Leucistic', 'bel', ['Lesser Platinum'], ''),
        ('Butter', I, 'Blue-eyed Leucistic', 'bel', [], ''),
        ('Banana', I, 'Super Banana', '', ['Coral Glow', '香蕉'], 'Banana males can sire mostly female or mostly male Banana babies (sex-linked).'),
        ('Enchi', I, 'Super Enchi', '', [], ''),
        ('Fire', I, 'Black-eyed Leucistic', '', ['火焰'], ''),
        ('Yellow Belly', I, 'Ivory', 'yellow_belly', ['YB', '黃腹'], ''),
        ('Cinnamon', I, 'Super Cinnamon', '', ['肉桂'], ''),
        ('Black Pastel', I, 'Super Black Pastel', '', [], ''),
        ('GHI', I, 'Super GHI', '', ['Gotta Have It'], ''),
        ('Leopard', I, 'Super Leopard', '', [], ''),
        ('Spider', D, '', '', ['蜘蛛'], 'Spider is linked to a head wobble (a neurological issue).'),
        ('Pinstripe', D, '', '', ['Pin'], ''),
        ('Clown', R, '', '', ['小丑'], ''),
        ('Pied', R, '', '', ['Piebald', '派'], ''),
        ('Albino', R, '', '', ['白化'], ''),
        ('Axanthic', R, '', '', ['Axanthic (VPI)'], 'Axanthic lines from different breeders are not always compatible.'),
        ('Desert Ghost', R, '', '', [], ''),
        ('Genetic Stripe', R, '', '', [], ''),
        ('Hypo', R, '', '', ['Ghost'], ''),
        ('Lavender Albino', R, '', '', [], ''),
        ('Caramel Albino', R, '', '', [], ''),
    ],
    'Leopard Geckos': [
        ('Tremper Albino', R, '', '', [], 'Tremper, Bell and Rainwater albinos are different genes: crossing two of them gives normal-looking hets.'),
        ('Bell Albino', R, '', '', [], ''),
        ('Rainwater Albino', R, '', '', ['Las Vegas Albino'], ''),
        ('Murphy Patternless', R, '', '', [], ''),
        ('Blizzard', R, '', '', ['暴風雪'], ''),
        ('Eclipse', R, '', '', ['日蝕'], ''),
        ('Mack Snow', I, 'Super Snow', '', [], ''),
        ('TUG Snow', I, 'Super TUG Snow', '', [], ''),
        ('Lemon Frost', I, 'Super Lemon Frost', '', [], 'Lemon Frost is linked to skin tumours.'),
        ('Enigma', D, '', '', [], 'Enigma is linked to Enigma syndrome (a neurological issue).'),
        ('White and Yellow', D, '', '', ['W&Y'], ''),
        ('Tangerine', L, '', '', [], ''),
        ('Bold Stripe', L, '', '', [], ''),
    ],
    'Corn Snakes': [
        ('Amelanistic', R, '', '', ['Amel'], ''),
        ('Anerythristic', R, '', '', ['Anery'], ''),
        ('Hypomelanistic', R, '', '', ['Hypo'], ''),
        ('Caramel', R, '', '', [], ''),
        ('Charcoal', R, '', '', [], ''),
        ('Lava', R, '', '', [], ''),
        ('Motley', R, '', 'motley', [], ''),
        ('Stripe', R, '', 'motley', [], ''),
        ('Diffused', R, '', '', ['Bloodred'], ''),
        ('Palmetto', R, '', '', [], ''),
        ('Scaleless', R, '', '', [], ''),
        ('Tessera', D, '', '', [], ''),
    ],
    'Crested Geckos': [
        ('Lilly White', I, 'Super Lilly White (not viable)', '', ['莉莉白'], 'Two copies of Lilly White are lethal: avoid pairing two Lilly Whites.'),
        ('Cappuccino', I, 'Frappuccino', '', ['卡布奇諾'], 'Two copies of Cappuccino (Frappuccino) are linked to health problems.'),
        ('Axanthic', R, '', '', [], ''),
        ('Harlequin', L, '', '', [], ''),
        ('Dalmatian', L, '', '', [], ''),
    ],
    'Western Hognose Snakes': [
        ('Albino', R, '', '', ['白化'], ''),
        ('Axanthic', R, '', '', [], ''),
        ('Toffeebelly', R, '', '', [], ''),
        ('Lavender', R, '', '', [], ''),
        ('Anaconda', I, 'Superconda', 'conda', [], ''),
        ('Arctic', I, 'Super Arctic', '', [], ''),
    ],
    'Bearded Dragons': [
        ('Hypomelanistic', R, '', '', ['Hypo'], ''),
        ('Translucent', R, '', '', ['Trans'], ''),
        ('Witblits', R, '', '', [], ''),
        ('Zero', R, '', '', [], ''),
        ('Leatherback', I, 'Silkback', '', [], 'Silkbacks have no scales and need extra care.'),
        ('Dunner', D, '', '', [], ''),
    ],
}


def seed(apps, schema_editor):
    Species = apps.get_model('post', 'Species')
    Gene = apps.get_model('genetics', 'Gene')
    GeneAlias = apps.get_model('genetics', 'GeneAlias')
    for species_name, genes in CATALOG.items():
        species = Species.objects.filter(name=species_name).order_by('id').first()
        if species is None:
            continue
        for name, inheritance, super_form, group, aliases, notes in genes:
            gene, _created = Gene.objects.get_or_create(
                species=species, name=name,
                defaults={'inheritance': inheritance, 'super_form': super_form, 'allele_group': group, 'notes': notes},
            )
            for alias in aliases:
                GeneAlias.objects.get_or_create(gene=gene, name=alias)


def reindex_listings(apps, schema_editor):
    # Listings that name a catalog gene become findable by its other names (白化 finds "Albino").
    # Built from the historical models here, with the app's pure text helpers.
    from genetics.lookup import _key, split_genetics
    from post import search
    Gene = apps.get_model('genetics', 'Gene')
    LiveAnimalPost = apps.get_model('post', 'LiveAnimalPost')
    names_by_species = {}
    for gene in Gene.objects.prefetch_related('aliases'):
        names = [gene.name, *(alias.name for alias in gene.aliases.all())] + ([gene.super_form] if gene.super_form else [])
        mapping = names_by_species.setdefault(gene.species_id, {})
        for name in names:
            mapping[_key(name)] = names
    for post in LiveAnimalPost.objects.exclude(genetics='').filter(species_id__in=list(names_by_species)).select_related('species'):
        title, body = search.listing_document(post, gene_aliases=False)
        mapping = names_by_species[post.species_id]
        extra = [name for part in split_genetics(post.genetics) for name in mapping.get(_key(part), [])]
        if extra:
            title = f"{title} {search.document(*extra)}"
        LiveAnimalPost.objects.filter(pk=post.pk).update(search_title=title, search_body=body)


class Migration(migrations.Migration):

    dependencies = [
        ('genetics', '0001_gene_catalog'),
        ('post', '0025_listing_search_document'),
    ]

    operations = [
        migrations.RunPython(seed, migrations.RunPython.noop),
        migrations.RunPython(reindex_listings, migrations.RunPython.noop),
    ]
