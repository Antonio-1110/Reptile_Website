"""
Apply order deadlines that have passed (auction/orders.py): winners who didn't pay, runner-up offers
that lapsed, sellers who didn't hand over, and confirmation windows that closed. Run it on a schedule
next to close_auctions, e.g. every 5 minutes from cron:

    python manage.py close_auctions && python manage.py process_orders
"""
from django.core.management.base import BaseCommand

from auction.orders import process_due_orders
from deals.services import expire_due


class Command(BaseCommand):
    help = 'Apply order deadlines that have passed.'

    def handle(self, *args, **options):
        changed = process_due_orders()
        self.stdout.write(f'Updated {changed} order(s).')
        # Offers and reservations (deals app) also run out on their own; doing it here means the
        # Heroku Scheduler job that already runs every 10 minutes covers them, with no new job to add.
        self.stdout.write(f'Closed {expire_due()} offer(s) and reservation(s).')
