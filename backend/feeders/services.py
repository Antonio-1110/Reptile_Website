from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _

from alerts.services import notify

from .models import RepeatOrder


def send_due_reminders(today=None):
    """Remind both sides of every active order due today (or missed), then move it to its next date."""
    today = today or timezone.localdate()
    count = 0
    due = RepeatOrder.objects.filter(status=RepeatOrder.Status.ACTIVE, next_due__lte=today).select_related('buyer', 'seller')
    for order in due:
        with transaction.atomic():
            order = RepeatOrder.objects.select_for_update().get(pk=order.pk)
            if order.status != RepeatOrder.Status.ACTIVE or order.next_due > today:
                continue
            next_due = order.next_due
            while next_due <= today:
                next_due += timedelta(days=order.every_days)
            order.next_due = next_due
            order.save(update_fields=['next_due', 'updated_at'])
        quantity, title, buyer = order.quantity, order.title, order.buyer.username
        notify([order.buyer], lambda: (
            _('Your repeat order is due today'), _('%(quantity)s from %(title)s.') % {'quantity': quantity, 'title': title},
        ), link='/repeat-orders')
        notify([order.seller], lambda: (
            _('Repeat order for %(buyer)s is due today') % {'buyer': buyer}, _('%(quantity)s from %(title)s.') % {'quantity': quantity, 'title': title},
        ), link='/repeat-orders')
        count += 1
    return count
