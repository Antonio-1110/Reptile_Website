"""
Starting data for the protected species check (post/protected.py). Staff can change any of it in the
admin (Species: trade rule, note, CITES appendix); a legal check of this list is still to be done.

Sources (looked up 2026-12-23, through search results rather than the official files themselves):
- 野生動物保育法 第35條 (Wildlife Conservation Act, Art. 35): protected wildlife may not be sold or
  displayed for sale without the authority's approval; Art. 40 makes it a criminal offence.
- 陸域保育類野生動物名錄 (Ministry of Agriculture): the Taiwan species below are on it. Their classes
  (I-III) were revised in 2024, so the notes don't name one.
- 指定禁止飼養輸入或輸出之動物 (Ministry of Agriculture, announced 2026-03-10, in force 2026-05-01):
  641 species households may not keep, among them every viper and elapid and the saltwater crocodile.
  Vipers and elapids are matched by name in post/protected.py rather than listed one by one here.
- CITES Appendices: for information only on the listing page. Most pythons, boas, chameleons, monitors,
  tegus, uromastyx, tortoises, the Tokay gecko, the diamondback terrapin and Kinosternon mud turtles are
  in Appendix II, which governs import and export, not keeping or selling one bred in Taiwan.
"""
import re

from django.db import migrations

PROTECTED_NOTE = '陸域保育類野生動物，野生動物保育法第35條：未經主管機關同意不得買賣 / Taiwan protected species (Wildlife Conservation Act, Art. 35)'
BANNED_NOTE = '指定禁止飼養動物，2026年5月1日起家庭不得飼養 / Households in Taiwan may not keep it from 1 May 2026'

PROHIBITED = {
    'Yellow-margined Box Turtles': (PROTECTED_NOTE, '', ['Yellow-margined Box Turtle', 'Cuora flavomarginata', '食蛇龜', '黃緣閉殼龜']),
    'Yellow Pond Turtles': (PROTECTED_NOTE, '', ['Yellow Pond Turtle', 'Mauremys mutica', '柴棺龜', '黃喉擬水龜']),
    'Hundred-pace Pit Vipers': (PROTECTED_NOTE, '', ['Hundred-pace Pit Viper', 'Deinagkistrodon acutus', '百步蛇']),
    "Kikuchi's Habus": (PROTECTED_NOTE, '', ["Kikuchi's Habu", 'Trimeresurus gracilis', '菊池氏龜殼花']),
    'Makazayazaya Pit Vipers': (PROTECTED_NOTE, '', ['Makazayazaya Pit Viper', 'Ovophis makazayazaya', '瑪家龜殼花', '阿里山龜殼花']),
    "Lu's Japalures": (PROTECTED_NOTE, '', ["Lu's Japalure", 'Diploderma luei', 'Japalura luei', '呂氏攀蜥']),
    '金絲蛇': (PROTECTED_NOTE, '', []),
    '赤腹游蛇': (PROTECTED_NOTE, '', []),
    'Saltwater Crocodiles': (BANNED_NOTE, '', ['Saltwater Crocodile', 'Estuarine Crocodile', 'Crocodylus porosus', '河口鱷', '鹹水鱷', '灣鱷']),
}

CITES_II = [
    'Ball Pythons', 'Boa Constrictors', 'Carpet Pythons', 'Green Tree Pythons', 'Blood Pythons', 'Rosy Boas',
    'Kenyan Sand Boas', 'Tokay Geckos', 'Veiled Chameleons', 'Panther Chameleons', 'Argentine Tegus',
    'Savannah Monitors', 'Uromastyx', '紅面蛋', '鑽紋龜', 'Sulcata Tortoises', 'Russian Tortoises',
    "Hermann's Tortoises", 'Leopard Tortoises',
]


def normalize(name):
    # A copy of post.species.normalize: migrations shouldn't import app code that may change later.
    return re.sub(r'[\W_]+', '', name.casefold())


def seed(apps, schema_editor):
    Species = apps.get_model('post', 'Species')
    SpeciesAlias = apps.get_model('post', 'SpeciesAlias')
    by_name = {}
    for species in Species.objects.all():
        by_name.setdefault(normalize(species.name), species)
    for alias in SpeciesAlias.objects.select_related('species'):
        by_name.setdefault(normalize(alias.name), alias.species)

    for name, (note, cites, aliases) in PROHIBITED.items():
        species = next((by_name[normalize(n)] for n in [name, *aliases] if normalize(n) in by_name), None)
        if species is None:
            species = Species.objects.create(name=name)
            by_name[normalize(name)] = species
        species.trade_rule = 'prohibited'
        species.trade_rule_note = note
        species.cites_appendix = cites
        species.save(update_fields=['trade_rule', 'trade_rule_note', 'cites_appendix'])
        for alias in aliases:
            if normalize(alias) not in by_name:
                SpeciesAlias.objects.create(species=species, name=alias)
                by_name[normalize(alias)] = species

    Species.objects.filter(name__in=CITES_II, cites_appendix='').update(cites_appendix='II')

    # Listings already up for a species that's now prohibited are hidden (staff can review them).
    LiveAnimalPost = apps.get_model('post', 'LiveAnimalPost')
    LiveAnimalPost.objects.filter(species__trade_rule='prohibited', status__in=['available', 'reserved']).update(is_hidden=True)


class Migration(migrations.Migration):

    dependencies = [
        ('post', '0032_protected_species_and_video_requests'),
    ]

    operations = [
        migrations.RunPython(seed, migrations.RunPython.noop),
    ]
