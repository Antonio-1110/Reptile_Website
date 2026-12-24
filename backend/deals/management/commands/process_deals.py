"""
Close offers nobody answered in time and reservations that ran out (deals app). `process_orders` runs
this too, so the existing 10-minute scheduler job covers it; this command is for running it alone.
"""
from django.core.management.base import BaseCommand

from deals.services import expire_due


class Command(BaseCommand):
    help = 'Close offers and reservations whose time is up.'

    def handle(self, *args, **options):
        self.stdout.write(f'Closed {expire_due()} offer(s) and reservation(s).')
