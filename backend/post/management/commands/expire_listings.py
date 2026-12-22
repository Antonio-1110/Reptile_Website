"""Ask sellers to renew stale listings, and take the ones they didn't renew off the marketplace (post/expiry.py)."""
from django.core.management.base import BaseCommand

from post import expiry


class Command(BaseCommand):
    help = 'Warn about and expire listings that have not been renewed.'

    def handle(self, *args, **options):
        warned, expired = expiry.run()
        self.stdout.write(f'Asked {warned} seller(s) to renew; expired {expired} listing(s).')
