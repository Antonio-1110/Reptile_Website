"""
Lists public text saved before contact details were refused in it (common/contact_text.py), so staff
can ask the seller to edit it or hide it. Only reports; it changes nothing.

    python manage.py find_contact_details
"""
from django.core.management.base import BaseCommand

from common.contact_text import find_contact_details

# (app label, model, fields): the public text the API now checks.
CHECKED = [
    ('post', 'LiveAnimalPost', ['title', 'description', 'genetics', 'guide_notes']),
    ('post', 'EquipmentPost', ['title', 'description', 'guide_notes']),
    ('post', 'ClutchAnimal', ['label', 'genetics']),
    ('account', 'Account', ['username', 'first_name', 'last_name', 'bio']),
    ('account', 'Review', ['comment']),
    ('wanted', 'WantedAd', ['title', 'description']),
    ('hatches', 'HatchPlan', ['title', 'description', 'female', 'male']),
    ('shop', 'Shop', ['story']),
    ('shop', 'BreedingAnimal', ['name', 'morph', 'note']),
    ('passports', 'Passport', ['name', 'genetics', 'sire_note', 'dam_note', 'origin_note', 'care_notes']),
    ('passports', 'PassportEntry', ['food', 'note']),
]


class Command(BaseCommand):
    help = 'List public text that contains phone numbers, emails, LINE IDs or social links.'

    def handle(self, *args, **options):
        from django.apps import apps

        found = 0
        for app_label, model_name, fields in CHECKED:
            model = apps.get_model(app_label, model_name)
            present = [name for name in fields if any(f.name == name for f in model._meta.get_fields())]
            for row in model.objects.only('pk', *present).iterator():
                for name in present:
                    kinds = find_contact_details(getattr(row, name))
                    if kinds:
                        found += 1
                        self.stdout.write(f'{app_label}.{model_name} #{row.pk} {name}: {", ".join(kinds)}')
        self.stdout.write(self.style.SUCCESS(f'{found} field(s) found.'))
