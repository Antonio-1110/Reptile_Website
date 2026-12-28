from django.core.management.base import BaseCommand

from passports.reminders import send_reminders


class Command(BaseCommand):
    help = 'Daily: remind keepers (site alert) about animals due for feeding or weighing, per their passport reminders.'

    def handle(self, *args, **options):
        count = send_reminders()
        self.stdout.write(f'Reminded {count} keeper(s).')
