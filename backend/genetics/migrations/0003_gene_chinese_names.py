"""
Chinese names for the starting gene catalog, as Taiwanese keepers write them, shown on the Chinese
site and found by search. Genes with no settled Chinese name keep the English one (staff can add a
name in the admin later). Only fills names that are still blank, so staff edits are kept.
"""
from django.db import migrations, models


# species: {gene: (Chinese name, Chinese two-copy name, Chinese notes)}
CHINESE = {
    'Ball Pythons': {
        'Pastel': ('粉彩', '超級粉彩', ''),
        'Mojave': ('莫哈維', '藍眼白', ''),
        'Lesser': ('輕白金', '藍眼白', ''),
        'Butter': ('奶油', '藍眼白', ''),
        'Banana': ('香蕉', '超級香蕉', '香蕉公蛇生下的香蕉寶寶可能大多是母的或大多是公的（性聯遺傳）。'),
        'Enchi': ('恩奇', '超級恩奇', ''),
        'Fire': ('火焰', '黑眼白', ''),
        'Yellow Belly': ('黃腹', '象牙', ''),
        'Cinnamon': ('肉桂', '超級肉桂', ''),
        'Black Pastel': ('黑粉彩', '超級黑粉彩', ''),
        'Leopard': ('豹紋', '超級豹紋', ''),
        'Spider': ('蜘蛛', '', '蜘蛛基因與搖頭（神經問題）有關。'),
        'Clown': ('小丑', '', ''),
        'Pied': ('派', '', ''),
        'Albino': ('白化', '', ''),
        'Axanthic': ('無黃', '', '不同繁殖者的無黃品系不一定相容。'),
        'Desert Ghost': ('沙漠幽靈', '', ''),
        'Lavender Albino': ('薰衣草白化', '', ''),
        'Caramel Albino': ('焦糖白化', '', ''),
    },
    'Leopard Geckos': {
        'Tremper Albino': ('川普白化', '', '川普、貝爾、雨水白化是不同的基因：互配生出的寶寶外觀正常，只是帶基因。'),
        'Bell Albino': ('貝爾白化', '', ''),
        'Rainwater Albino': ('雨水白化', '', ''),
        'Blizzard': ('暴風雪', '', ''),
        'Eclipse': ('日蝕', '', ''),
        'Mack Snow': ('馬克雪花', '超級雪花', ''),
        'TUG Snow': ('TUG 雪花', '超級 TUG 雪花', ''),
        'Lemon Frost': ('檸檬霜', '超級檸檬霜', '檸檬霜與皮膚腫瘤有關。'),
        'Enigma': ('', '', 'Enigma 與 Enigma 症候群（神經問題）有關。'),
        'Tangerine': ('橘化', '', ''),
    },
    'Corn Snakes': {
        'Amelanistic': ('白化', '', ''),
        'Caramel': ('焦糖', '', ''),
        'Lava': ('熔岩', '', ''),
        'Stripe': ('條紋', '', ''),
        'Diffused': ('血紅', '', ''),
        'Scaleless': ('無鱗', '', ''),
    },
    'Crested Geckos': {
        'Lilly White': ('莉莉白', '超級莉莉白（無法存活）', '兩份莉莉白基因會致死：避免兩隻莉莉白配對。'),
        'Cappuccino': ('卡布奇諾', '', '兩份卡布奇諾基因（Frappuccino）與健康問題有關。'),
        'Axanthic': ('無黃', '', ''),
        'Dalmatian': ('大麥町', '', ''),
    },
    'Western Hognose Snakes': {
        'Albino': ('白化', '', ''),
        'Axanthic': ('無黃', '', ''),
        'Lavender': ('薰衣草', '', ''),
        'Anaconda': ('森蚺', '超級森蚺', ''),
        'Arctic': ('北極', '超級北極', ''),
    },
    'Bearded Dragons': {
        'Translucent': ('透明', '', ''),
        'Leatherback': ('', '', 'Silkback 沒有鱗片，需要更多照顧。'),
    },
}


def add_chinese_names(apps, schema_editor):
    Gene = apps.get_model('genetics', 'Gene')
    for species_name, genes in CHINESE.items():
        for gene in Gene.objects.filter(species__name=species_name, name__in=list(genes)):
            name_zh, super_zh, notes_zh = genes[gene.name]
            changed = []
            for field, value in (('name_zh', name_zh), ('super_form_zh', super_zh), ('notes_zh', notes_zh)):
                if value and not getattr(gene, field):
                    setattr(gene, field, value)
                    changed.append(field)
            if changed:
                gene.save(update_fields=changed)


def reindex_listings(apps, schema_editor):
    # Listings naming a catalog gene become findable by its Chinese name (粉彩 finds "Pastel").
    from genetics.lookup import _key, split_genetics
    from post import search
    Gene = apps.get_model('genetics', 'Gene')
    LiveAnimalPost = apps.get_model('post', 'LiveAnimalPost')
    names_by_species = {}
    for gene in Gene.objects.prefetch_related('aliases'):
        names = [gene.name, *(alias.name for alias in gene.aliases.all())]
        names += [name for name in (gene.super_form, gene.name_zh, gene.super_form_zh) if name]
        mapping = names_by_species.setdefault(gene.species_id, {})
        for name in names:
            mapping[_key(name)] = names
    from post.clutch import genetics_text
    posts = LiveAnimalPost.objects.filter(species_id__in=list(names_by_species)).select_related('species')
    for post in posts.prefetch_related('species__aliases', 'clutch_animals'):
        genetics = '/'.join(filter(None, [post.genetics, genetics_text(post)]))
        if not genetics:
            continue
        title, body = search.listing_document(post, gene_aliases=False)
        mapping = names_by_species[post.species_id]
        extra = [name for part in split_genetics(genetics) for name in mapping.get(_key(part), [])]
        if extra:
            title = f"{title} {search.document(*extra)}"
        LiveAnimalPost.objects.filter(pk=post.pk).update(search_title=title, search_body=body)


class Migration(migrations.Migration):

    dependencies = [
        ("genetics", "0002_seed_gene_catalog"),
        ("post", "0036_inquiry_message"),
    ]

    operations = [
        migrations.AddField(
            model_name="gene",
            name="name_zh",
            field=models.CharField(
                blank=True, max_length=60, verbose_name="Chinese name"
            ),
        ),
        migrations.AddField(
            model_name="gene",
            name="notes_zh",
            field=models.CharField(
                blank=True, max_length=300, verbose_name="Chinese notes"
            ),
        ),
        migrations.AddField(
            model_name="gene",
            name="super_form_zh",
            field=models.CharField(
                blank=True, max_length=80, verbose_name="Chinese two-copy name"
            ),
        ),
        migrations.RunPython(add_chinese_names, migrations.RunPython.noop),
        migrations.RunPython(reindex_listings, migrations.RunPython.noop),
    ]
