"""
Close every auction whose end time has passed: record the winner and refund the other bidders'
deposits. Also tells watchers when an auction they follow is about to end. Run it on a schedule (e.g. every minute from cron):

    python manage.py close_auctions
"""
from django.core.management.base import BaseCommand

from auction.services import send_ending_soon_alerts, settle_due_auctions


class Command(BaseCommand):
    help = 'Settle auctions whose end time has passed.'

    def handle(self, *args, **options):
        settled = settle_due_auctions()
        alerted = send_ending_soon_alerts()
        self.stdout.write(f'Settled {len(settled)} auction(s); told {alerted} watcher(s) an auction ends soon.')
