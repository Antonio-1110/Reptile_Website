"""
A starter list of clinics that say on their own websites that they treat reptiles. Each detail here
(address, phone, which animals) was read from the page in `source_url` on `checked_on`; nothing was
filled in from memory or from third-party lists. Where the clinic's own site didn't give an address,
it's left blank and the page's map link searches by name instead. Staff keep the list in the admin
from here on.
"""
from datetime import date

from django.db import migrations

CHECKED_ON = date(2026, 12, 23)

CLINICS = [
    {
        'name_zh': '亞各特殊寵物專科醫院 南港總院',
        'city': 'TPE',
        'address': '臺北市南港區研究院路一段101巷12號',
        'phone': '02-2653-3636',
        'website': 'https://www.ark.vet/',
        'note_zh': '爬蟲類（陸龜、蜥蜴、蛇）與兩棲類；可用 LINE 預約',
        'note_en': 'Reptiles (tortoises, lizards, snakes) and amphibians; book on LINE',
    },
    {
        'name_zh': '亞各特殊寵物專科醫院 板橋陽明分院',
        'city': 'NWT',
        'address': '新北市板橋區陽明街49號',
        'phone': '02-8258-9220',
        'website': 'https://www.ark.vet/',
        'note_zh': '爬蟲類與兩棲類；可用 LINE 預約',
        'note_en': 'Reptiles and amphibians; book on LINE',
    },
    {
        'name_zh': '亞馬森特寵專科醫院',
        'city': 'TPE',
        'address': '臺北市內湖區內湖路二段39-2號',
        'phone': '02-8792-3248',
        'website': 'https://www.amazonah.com/',
        'note_zh': '只看非犬貓寵物，包括爬蟲類與兩棲類',
        'note_en': 'Exotics only, including reptiles and amphibians',
    },
    {
        'name_zh': '牧光特殊寵物專科醫院',
        'name_en': 'Lumos Exotic Animal Clinic',
        'city': 'TPE',
        'address': '臺北市大同區民族西路65號1樓',
        'phone': '02-2592-6590',
        'website': 'https://lumosvet.weebly.com/',
        'source_url': 'https://lumosvet.weebly.com/contact.html',
        'note_zh': '陸龜、箱龜、水龜、守宮、蜥蜴、各種蛇類',
        'note_en': 'Tortoises, box turtles, water turtles, geckos, lizards and snakes',
    },
    {
        'name_zh': '臺大動物醫院 特殊寵物門診',
        'name_en': 'National Taiwan University Veterinary Hospital (exotic pets)',
        'city': 'TPE',
        'address': '臺北市大安區基隆路三段153號',
        'phone': '02-2739-6828',
        'website': 'https://www.vh.ntu.edu.tw/',
        'note_zh': '非犬貓的特殊寵物門診；初診請現場掛號',
        'note_en': 'Exotic pet clinic; first visits register in person',
    },
    {
        'name_zh': '琪欣動物醫院 龜山分院',
        'city': 'TYN',
        'address': '桃園市龜山區文三一街65號',
        'phone': '03-397-9825',
        'website': 'https://www.cherishvet.com/',
        'source_url': 'https://www.cherishvet.com/techong.html',
        'note_zh': '特寵門診看烏龜、守宮、蜥蜴、蛇；不看鳥類',
        'note_en': 'Exotics clinic sees turtles, geckos, lizards and snakes; no birds',
    },
    {
        'name_zh': '秘境野生動物專科醫院',
        'city': 'HSQ',
        'phone': '03-668-5559',
        'website': 'https://www.meah.com.tw/',
        'note_zh': '竹北；水龜、陸龜、箱龜、守宮、蜥蜴、蛇、角蛙，其他物種請來電詢問',
        'note_en': 'Zhubei; turtles, tortoises, geckos, lizards, snakes and horned frogs; call about other species',
    },
    {
        'name_zh': '凡賽爾動物醫院',
        'city': 'TXG',
        'address': '臺中市西屯區重慶路8號',
        'phone': '04-2312-1880',
        'website': 'https://www.tcpetbird.com/',
        'source_url': 'https://www.tcpetbird.com/paper/services_index.php',
        'note_zh': '專看爬蟲類、鳥類與小型哺乳類；烏龜、蜥蜴、變色龍、蛙類',
        'note_en': 'Reptiles, birds and small mammals; turtles, lizards, chameleons and frogs',
    },
    {
        'name_zh': '中興大學獸醫教學醫院 野生動物科',
        'name_en': 'National Chung Hsing University Veterinary Teaching Hospital (wildlife and exotics)',
        'city': 'TXG',
        'address': '臺中市向上路一段21號',
        'phone': '04-2287-0180',
        'website': 'http://www.vmth.nchu.edu.tw/',
        'note_zh': '看無毒蛇、蜥蜴、烏龜、青蛙等；各醫師看的物種不同，請先來電',
        'note_en': 'Non-venomous snakes, lizards, turtles, frogs and more; vets differ by species, so call first',
    },
    {
        'name_zh': '嘉義大學獸醫學院附設動物醫院 特殊寵物科',
        'name_en': 'National Chiayi University Veterinary Hospital (exotic pets)',
        'city': 'CYI',
        'address': '嘉義市新民路580號',
        'phone': '05-273-2988',
        'website': 'https://www.ncyu.edu.tw/ncyuvh/',
        'source_url': 'https://website.ncyu.edu.tw/ncyuvh/Contents?nodeId=57470',
        'note_zh': '爬蟲類、兩棲類、鳥類與小型哺乳類；建議先來電預約',
        'note_en': 'Reptiles, amphibians, birds and small mammals; phone ahead to book',
    },
    {
        'name_zh': '峽灣動物醫院',
        'city': 'TNN',
        'address': '臺南市北區西門路四段440、442號',
        'phone': '06-251-7213',
        'website': 'https://www.fiordah.com/',
        'note_zh': '蜥蜴、龜、蛇等爬蟲類與兩棲類；建議先電話或 LINE 預約',
        'note_en': 'Lizards, turtles, snakes and amphibians; book by phone or LINE',
    },
    {
        'name_zh': '酷比動物醫院',
        'city': 'TNN',
        'address': '臺南市東區崇德路124號',
        'phone': '06-267-6333',
        'website': 'https://www.coobihospital.com/',
        'note_zh': '特殊寵物門診（烏龜、蛇、蜥蜴、兩棲類）採預約制',
        'note_en': 'Exotics clinic (turtles, snakes, lizards, amphibians) by appointment',
    },
]


def add_clinics(apps, schema_editor):
    VetClinic = apps.get_model('vets', 'VetClinic')
    for clinic in CLINICS:
        details = {'source_url': clinic.get('website'), **clinic}
        VetClinic.objects.create(checked_on=CHECKED_ON, **details)


def remove_clinics(apps, schema_editor):
    VetClinic = apps.get_model('vets', 'VetClinic')
    VetClinic.objects.filter(name_zh__in=[clinic['name_zh'] for clinic in CLINICS]).delete()


class Migration(migrations.Migration):
    dependencies = [('vets', '0001_vet_clinic')]

    operations = [migrations.RunPython(add_clinics, remove_clinics)]
