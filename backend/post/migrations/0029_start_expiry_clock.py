from django.db import migrations
from django.utils import timezone


def start_clock(apps, schema_editor):
    # Listings from before expiry existed count from the day it shipped, so their sellers aren't all
    # asked to renew (and then expired) on the first run of expire_listings.
    now = timezone.now()
    for name in ('LiveAnimalPost', 'EquipmentPost'):
        apps.get_model('post', name).objects.filter(renewed_at__isnull=True).update(renewed_at=now)


class Migration(migrations.Migration):
    dependencies = [('post', '0028_care_sheets')]
    operations = [migrations.RunPython(start_clock, migrations.RunPython.noop)]
