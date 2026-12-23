"""Email the newest listings to accounts that opted in to the weekly email (post/weekly.py). Run daily."""
from django.core.management.base import BaseCommand

from post import weekly


class Command(BaseCommand):
    help = 'Send the opt-in weekly "new this week" email to accounts that are due one.'

    def handle(self, *args, **options):
        self.stdout.write(f'Sent {weekly.send_all()} weekly email(s).')
