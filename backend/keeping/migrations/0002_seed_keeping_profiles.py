"""
Starting keeping profiles for the species Taiwanese keepers buy most. Prices are rough NT$ ranges for
new equipment in 2026 (used gear on the marketplace is cheaper); staff can change any of it in the
admin. Never overwrites a profile staff already edited.
"""
from django.db import migrations

ENC, HEAT, LIGHT, CLIMATE, DECOR = 'enclosure', 'heating', 'lighting', 'climate', 'substrateDecor'

PROFILES = {
    'Ball Pythons': dict(
        level='beginner', handling='tolerates', space='medium', active='night', diet='rodents', life=30, length=120,
        food=(2000, 4000), note=('Calm and slow; eats a frozen mouse or rat every week or two.', '個性溫和動作慢，一到兩週餵一次冷凍鼠。'),
        items=[(ENC, '90 cm PVC or glass enclosure', '90 公分 PVC 或玻璃飼養箱', 3000, 6000),
               (HEAT, 'Heat mat or panel', '加熱墊或加熱板', 800, 2000),
               (CLIMATE, 'Thermostat and thermometer', '溫控器與溫度計', 900, 2000),
               (DECOR, 'Two hides, water bowl, substrate', '兩個躲避屋、水盆、底材', 800, 1500)]),
    'Corn Snakes': dict(
        level='beginner', handling='tolerates', space='medium', active='dusk', diet='rodents', life=20, length=130,
        food=(1000, 2500), note=('Hardy, active and easy to feed; a classic first snake.', '強健活潑又好餵，經典的第一條蛇。'),
        items=[(ENC, '90 cm enclosure with a locking lid', '90 公分可上鎖飼養箱', 2500, 5000),
               (HEAT, 'Heat mat', '加熱墊', 600, 1500),
               (CLIMATE, 'Thermostat and thermometer', '溫控器與溫度計', 900, 2000),
               (DECOR, 'Hides, branches, water bowl, substrate', '躲避屋、爬枝、水盆、底材', 600, 1500)]),
    'Western Hognose Snakes': dict(
        level='beginner', handling='tolerates', space='small', active='day', diet='rodents', life=18, length=70,
        food=(1000, 2500), note=('Small and full of character; bluffs but rarely bites.', '體型小又有個性，會裝兇但很少真咬。'),
        items=[(ENC, '60-90 cm enclosure', '60-90 公分飼養箱', 2000, 4000),
               (HEAT, 'Heat mat', '加熱墊', 600, 1500),
               (CLIMATE, 'Thermostat and thermometer', '溫控器與溫度計', 900, 2000),
               (DECOR, 'Deep substrate for burrowing, hides, water bowl', '可鑽的厚底材、躲避屋、水盆', 600, 1500)]),
    'California Kingsnakes': dict(
        level='beginner', handling='tolerates', space='medium', active='day', diet='rodents', life=20, length=120,
        food=(1000, 2500), note=('Bold, strong feeders; keep one per enclosure.', '食慾旺盛又大膽，一箱只養一條。'),
        items=[(ENC, '90 cm enclosure with a locking lid', '90 公分可上鎖飼養箱', 2500, 5000),
               (HEAT, 'Heat mat', '加熱墊', 600, 1500),
               (CLIMATE, 'Thermostat and thermometer', '溫控器與溫度計', 900, 2000),
               (DECOR, 'Hides, water bowl, substrate', '躲避屋、水盆、底材', 600, 1500)]),
    'Kenyan Sand Boas': dict(
        level='beginner', handling='tolerates', space='small', active='dusk', diet='rodents', life=20, length=60,
        food=(800, 1500), note=('Small, slow and lives mostly under the sand.', '體型小、動作慢，大多時間躲在沙裡。'),
        items=[(ENC, '60 cm enclosure', '60 公分飼養箱', 1500, 3000),
               (HEAT, 'Heat mat', '加熱墊', 600, 1500),
               (CLIMATE, 'Thermostat and thermometer', '溫控器與溫度計', 900, 2000),
               (DECOR, 'Sand or aspen substrate, a flat stone', '沙或白楊木屑底材、平石', 400, 1000)]),
    'Rosy Boas': dict(
        level='beginner', handling='tolerates', space='small', active='dusk', diet='rodents', life=25, length=80,
        food=(800, 1500), note=('Gentle and slow-moving; needs a dry enclosure.', '溫和緩慢，需要乾燥的環境。'),
        items=[(ENC, '60 cm enclosure', '60 公分飼養箱', 1500, 3000),
               (HEAT, 'Heat mat', '加熱墊', 600, 1500),
               (CLIMATE, 'Thermostat and thermometer', '溫控器與溫度計', 900, 2000),
               (DECOR, 'Dry substrate, hides, rocks', '乾燥底材、躲避屋、石頭', 500, 1200)]),
    'Boa Constrictors': dict(
        level='intermediate', handling='tolerates', space='large', active='night', diet='rodents', life=25, length=250,
        food=(4000, 8000), note=('Calm but grows big and strong; plan for a large enclosure.', '個性穩定但會長得又大又壯，要準備大飼養箱。'),
        items=[(ENC, '180 cm enclosure', '180 公分飼養箱', 8000, 15000),
               (HEAT, 'Heat panel', '加熱板', 1500, 3000),
               (CLIMATE, 'Thermostat and thermometer', '溫控器與溫度計', 900, 2000),
               (DECOR, 'Large hides, heavy water bowl, branches', '大型躲避屋、重水盆、爬枝', 1500, 3000)]),
    'Leopard Geckos': dict(
        level='beginner', handling='tolerates', space='small', active='night', diet='insects', life=20, length=22,
        food=(3000, 5000), note=('Small, tame and easy to keep; eats live insects.', '小巧溫馴好照顧，吃活體昆蟲。'),
        items=[(ENC, '60 cm enclosure', '60 公分飼養箱', 1500, 3500),
               (HEAT, 'Heat mat', '加熱墊', 600, 1500),
               (CLIMATE, 'Thermostat and thermometer', '溫控器與溫度計', 900, 2000),
               (DECOR, 'Warm, cool and humid hides, substrate, dishes', '冷熱區與濕躲避屋、底材、食水盆', 500, 1200)]),
    'African Fat-tailed Geckos': dict(
        level='beginner', handling='tolerates', space='small', active='night', diet='insects', life=20, length=20,
        food=(3000, 5000), note=('Like a leopard gecko, but likes it a bit more humid.', '跟豹紋守宮相似，但喜歡較潮濕。'),
        items=[(ENC, '60 cm enclosure', '60 公分飼養箱', 1500, 3500),
               (HEAT, 'Heat mat', '加熱墊', 600, 1500),
               (CLIMATE, 'Thermostat and hygrometer', '溫控器與濕度計', 1000, 2200),
               (DECOR, 'Humid hide, substrate, dishes', '濕躲避屋、底材、食水盆', 500, 1200)]),
    'Crested Geckos': dict(
        level='beginner', handling='tolerates', space='small', active='night', diet='prepared', life=20, length=20,
        food=(2000, 3500), note=('Needs no heat in most Taiwanese homes; eats a powdered fruit diet.', '台灣室溫多半不用加溫，吃果泥粉。'),
        items=[(ENC, 'Tall 45 x 45 x 60 cm enclosure', '45x45x60 公分高型飼養箱', 2000, 4000),
               (CLIMATE, 'Hygrometer and spray bottle or mister', '濕度計與噴壺或噴霧器', 500, 2000),
               (DECOR, 'Branches, plants, substrate', '爬枝、植物、底材', 800, 2000)]),
    'Gargoyle Geckos': dict(
        level='beginner', handling='tolerates', space='small', active='night', diet='prepared', life=20, length=22,
        food=(2000, 3500), note=('Sturdier cousin of the crested gecko; same easy diet.', '睫角守宮的強壯表親，一樣好餵。'),
        items=[(ENC, 'Tall 45 x 45 x 60 cm enclosure', '45x45x60 公分高型飼養箱', 2000, 4000),
               (CLIMATE, 'Hygrometer and spray bottle', '濕度計與噴壺', 500, 1500),
               (DECOR, 'Branches, plants, substrate', '爬枝、植物、底材', 800, 2000)]),
    'Tokay Geckos': dict(
        level='intermediate', handling='look', space='small', active='night', diet='insects', life=15, length=30,
        food=(3000, 5000), note=('Striking and loud, but bites hard: one to watch, not hold.', '外型亮眼叫聲響亮，但咬人很痛，適合觀賞。'),
        items=[(ENC, 'Tall 45 x 45 x 60 cm enclosure', '45x45x60 公分高型飼養箱', 2000, 4000),
               (HEAT, 'Low-wattage heat lamp', '低瓦數加溫燈', 600, 1500),
               (CLIMATE, 'Thermostat and hygrometer', '溫控器與濕度計', 1000, 2200),
               (DECOR, 'Cork bark, plants, substrate', '軟木樹皮、植物、底材', 800, 2000)]),
    'Bearded Dragons': dict(
        level='beginner', handling='likes', space='large', active='day', diet='omnivore', life=12, length=50,
        food=(6000, 12000), note=('Friendly and active by day; needs strong heat and UVB light.', '親人又白天活躍，需要強熱源與 UVB 燈。'),
        items=[(ENC, '120 cm enclosure', '120 公分飼養箱', 5000, 10000),
               (HEAT, 'Basking lamp', '曬點燈', 600, 1500),
               (LIGHT, 'T5 UVB tube and fitting', 'T5 UVB 燈管與燈座', 1500, 3000),
               (CLIMATE, 'Thermostat and thermometer', '溫控器與溫度計', 900, 2000),
               (DECOR, 'Basking rock, hides, substrate', '曬台、躲避屋、底材', 1000, 2000)]),
    'Blue-tongued Skinks': dict(
        level='beginner', handling='likes', space='large', active='day', diet='omnivore', life=20, length=50,
        food=(3000, 6000), note=('Sturdy, curious and easy to handle; eats almost anything.', '強壯好奇又好上手，幾乎什麼都吃。'),
        items=[(ENC, '120 cm enclosure', '120 公分飼養箱', 5000, 9000),
               (HEAT, 'Basking lamp', '曬點燈', 600, 1500),
               (LIGHT, 'UVB tube and fitting', 'UVB 燈管與燈座', 1500, 3000),
               (CLIMATE, 'Thermostat and thermometer', '溫控器與溫度計', 900, 2000),
               (DECOR, 'Deep substrate, hides, water bowl', '厚底材、躲避屋、水盆', 800, 1500)]),
    'Veiled Chameleons': dict(
        level='intermediate', handling='look', space='medium', active='day', diet='insects', life=7, length=50,
        food=(4000, 8000), note=('Amazing to watch, but stresses when handled and needs misting.', '觀賞性極高，但怕被抓，需要噴霧。'),
        items=[(ENC, 'Tall mesh enclosure', '高型網籠', 3000, 6000),
               (HEAT, 'Basking lamp', '曬點燈', 600, 1500),
               (LIGHT, 'T5 UVB tube and fitting', 'T5 UVB 燈管與燈座', 1500, 3000),
               (CLIMATE, 'Mister or dripper and hygrometer', '噴霧或滴水器與濕度計', 2000, 5000),
               (DECOR, 'Live plants and branches', '活體植物與爬枝', 1000, 2500)]),
    'Russian Tortoises': dict(
        level='beginner', handling='tolerates', space='large', active='day', diet='plants', life=40, length=20,
        food=(2000, 4000), note=('Small, hardy tortoise that lives for decades; eats greens.', '體型小又強健，可活數十年，吃蔬菜野草。'),
        items=[(ENC, 'Tortoise table, 120 cm or more', '120 公分以上陸龜箱', 3000, 6000),
               (HEAT, 'Basking lamp', '曬點燈', 600, 1500),
               (LIGHT, 'UVB tube and fitting', 'UVB 燈管與燈座', 1500, 3000),
               (DECOR, 'Soil substrate, hide, shallow water dish', '土壤底材、躲避屋、淺水盆', 800, 1500)]),
    'Common Musk Turtles': dict(
        level='beginner', handling='look', space='medium', active='day', diet='fish', life=30, length=12,
        food=(1000, 2000), note=('Small water turtle that stays small; needs a filtered tank.', '一直維持小體型的水龜，需要有過濾的水族箱。'),
        items=[(ENC, '60-90 cm aquarium', '60-90 公分水族箱', 2500, 5000),
               (CLIMATE, 'Filter and water heater', '過濾器與加溫棒', 1500, 4000),
               (LIGHT, 'UVB lamp', 'UVB 燈', 1000, 2000),
               (DECOR, 'Basking spot and decor', '曬台與造景', 500, 1500)]),
    'Sulcata Tortoises': dict(
        level='advanced', handling='tolerates', space='large', active='day', diet='plants', life=70, length=70,
        food=(5000, 12000), note=('Grows to 40 kg or more and outlives most keepers: a lifelong plan.', '會長到 40 公斤以上、壽命比飼主還長，要有終身規劃。'),
        items=[(ENC, 'Indoor room or outdoor pen', '室內房間或戶外圍欄', 10000, 30000),
               (HEAT, 'Heat lamp and a heated shelter', '加溫燈與保溫小屋', 1500, 4000),
               (LIGHT, 'UVB lamp', 'UVB 燈', 1500, 3000),
               (DECOR, 'Substrate and hides', '底材與躲避處', 1000, 3000)]),
    'Argentine Tegus': dict(
        level='advanced', handling='tolerates', space='large', active='day', diet='omnivore', life=18, length=120,
        food=(8000, 15000), note=('Smart and can be tame, but grows big and needs a room-sized setup.', '聰明可親人，但體型大，需要房間般的空間。'),
        items=[(ENC, '240 cm enclosure', '240 公分飼養箱', 15000, 30000),
               (HEAT, 'Basking lamps', '曬點燈', 1200, 3000),
               (LIGHT, 'T5 UVB tube and fitting', 'T5 UVB 燈管與燈座', 1500, 3000),
               (CLIMATE, 'Thermostat and hygrometer', '溫控器與濕度計', 1000, 2200),
               (DECOR, 'Deep soil, large hide, water tub', '厚土壤、大躲避屋、水盆', 2000, 4000)]),
}


def seed(apps, schema_editor):
    Species = apps.get_model('post', 'Species')
    KeepingProfile = apps.get_model('keeping', 'KeepingProfile')
    SetupItem = apps.get_model('keeping', 'SetupItem')
    for name, data in PROFILES.items():
        species = Species.objects.filter(name=name).first()
        if species is None or KeepingProfile.objects.filter(species=species).exists():
            continue
        profile = KeepingProfile.objects.create(
            species=species, level=data['level'], handling=data['handling'], space=data['space'],
            active=data['active'], diet=data['diet'], lifespan_years=data['life'], adult_length_cm=data['length'],
            food_per_year_low=data['food'][0], food_per_year_high=data['food'][1],
            note_en=data['note'][0], note_zh=data['note'][1],
        )
        SetupItem.objects.bulk_create([
            SetupItem(profile=profile, category=category, item_en=item_en, item_zh=item_zh, cost_low=low, cost_high=high, position=index)
            for index, (category, item_en, item_zh, low, high) in enumerate(data['items'])
        ])


class Migration(migrations.Migration):
    dependencies = [
        ('keeping', '0001_initial'),
        ('post', '0018_seed_species_catalog'),
    ]

    operations = [migrations.RunPython(seed, migrations.RunPython.noop)]
