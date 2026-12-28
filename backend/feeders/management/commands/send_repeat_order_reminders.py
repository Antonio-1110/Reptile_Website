from django.core.management.base import BaseCommand

from feeders.services import send_due_reminders


class Command(BaseCommand):
    help = 'Daily: remind buyers and sellers of feeder repeat orders due today, and move each to its next date.'

    def handle(self, *args, **options):
        self.stdout.write(f'Reminded {send_due_reminders()} repeat order(s).')
