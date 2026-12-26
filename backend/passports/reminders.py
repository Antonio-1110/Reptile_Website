"""
Feeding and weighing reminders. Each animal can have its own rhythm (feed every 7 days, weigh every
30); an animal is due that many days after its last logged meal or weighing, or after its passport was
made when nothing is logged yet. Keepers get one site alert a day at most, listing every animal due,
and only once for each due date: logging the meal is what moves the next one along.
"""
from datetime import timedelta

from django.db.models import Max, Q
from django.utils import timezone
from django.utils.translation import gettext as _, ngettext

from alerts.services import notify

from .models import Passport, PassportEntry

# The alert names this many animals and counts the rest.
NAMES_IN_ALERT = 5


def with_last_dates(queryset):
    return queryset.annotate(
        last_fed_on=Max('entries__date', filter=Q(entries__kind=PassportEntry.Kind.FED)),
        last_weighed_on=Max('entries__date', filter=Q(entries__kind=PassportEntry.Kind.WEIGHT)),
    )


def _due(every, last, created):
    if not every:
        return None
    start = last or timezone.localdate(created)
    return start + timedelta(days=every)


def feed_due(passport):
    last = getattr(passport, 'last_fed_on', None)
    if not hasattr(passport, 'last_fed_on'):
        entry = passport.entries.filter(kind=PassportEntry.Kind.FED).order_by('-date').first()
        last = entry.date if entry else None
    return _due(passport.feed_every_days, last, passport.created_at)


def weigh_due(passport):
    if not hasattr(passport, 'last_weighed_on'):
        entry = passport.entries.filter(kind=PassportEntry.Kind.WEIGHT).order_by('-date').first()
        last = entry.date if entry else None
    else:
        last = passport.last_weighed_on
    return _due(passport.weigh_every_days, last, passport.created_at)


def due_now(passport, today):
    """[('feed'|'weigh', due date)] for what's due by `today`."""
    jobs = []
    for kind, due in (('feed', feed_due(passport)), ('weigh', weigh_due(passport))):
        if due is not None and due <= today:
            jobs.append((kind, due))
    return jobs


def send_reminders(today=None):
    """One alert per keeper with animals newly due. Returns how many keepers were reminded."""
    today = today or timezone.localdate()
    passports = with_last_dates(
        Passport.objects.filter(owner__is_active=True)
        .filter(Q(feed_every_days__isnull=False) | Q(weigh_every_days__isnull=False))
        .select_related('owner', 'species')
    ).order_by('owner_id', 'name', 'id')
    by_owner = {}
    for passport in passports:
        jobs = due_now(passport, today)
        # Remind once per due date: a reminder on or after the latest due date already covered it.
        if not jobs or (passport.reminded_on and passport.reminded_on >= max(due for _kind, due in jobs)):
            continue
        by_owner.setdefault(passport.owner, []).append((passport, [kind for kind, _due in jobs]))
    for owner, due in by_owner.items():
        _remind(owner, due)
        Passport.objects.filter(pk__in=[passport.pk for passport, _jobs in due]).update(reminded_on=today)
    return len(by_owner)


def _remind(owner, due):
    def build():
        lines = []
        for passport, jobs in due[:NAMES_IN_ALERT]:
            name = passport.name or passport.code
            if jobs == ['feed']:
                lines.append(_('%(name)s: feeding') % {'name': name})
            elif jobs == ['weigh']:
                lines.append(_('%(name)s: weighing') % {'name': name})
            else:
                lines.append(_('%(name)s: feeding and weighing') % {'name': name})
        rest = len(due) - NAMES_IN_ALERT
        if rest > 0:
            lines.append(ngettext('and %(count)s more', 'and %(count)s more', rest) % {'count': rest})
        title = ngettext('%(count)s animal is due for care', '%(count)s animals are due for care', len(due)) % {'count': len(due)}
        return title, '\n'.join(lines)
    notify([owner], build, link='/passports')
