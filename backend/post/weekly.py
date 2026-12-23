"""
The opt-in weekly "new this week" email: the newest listings on the marketplace, for people who ticked
the box in Settings (Account.weekly_digest). Run daily; each account gets at most one a week:

    python manage.py send_weekly_digest

It carries titles, prices and links only. Seller contact details never go out in bulk (AGENTS.md §3).
"""
from datetime import timedelta

from django.conf import settings
from django.db.models import Q
from django.utils import timezone
from django.utils.translation import gettext as _

from account.models import Account
from common.money import format_money
from common.notifications import send_notification

from .models import BasePost, EquipmentPost, LiveAnimalPost

WEEK = timedelta(days=7)
# A little under a week, so a daily job that runs a few minutes earlier than last time still sends.
RESEND_AFTER = timedelta(days=6, hours=20)


def new_listings(since, limit, exclude_account=None):
    """The newest published, unsold listings since `since`, both kinds, newest first."""
    on_sale = Q(status__in=[BasePost.Status.AVAILABLE, BasePost.Status.RESERVED], created_at__gte=since)
    animals = LiveAnimalPost.objects.filter(LiveAnimalPost.PUBLISHED, on_sale)
    equipment = EquipmentPost.objects.filter(on_sale, is_hidden=False, account__is_active=True)
    if exclude_account is not None:
        blocked = Q(account=exclude_account) | Q(account__blocks_made__blocked=exclude_account) | Q(account__blocks_received__blocker=exclude_account)
        animals, equipment = animals.exclude(blocked), equipment.exclude(blocked)
    posts = list(animals.order_by('-created_at')[:limit]) + list(equipment.order_by('-created_at')[:limit])
    posts.sort(key=lambda post: post.created_at, reverse=True)
    return posts[:limit]


def _path(post):
    return f'/equipment/{post.pk}' if isinstance(post, EquipmentPost) else f'/posts/{post.pk}'


def _email(posts):
    lines = '\n'.join(
        f'- {post.title}' + (f' ({format_money(post.price)})' if post.price is not None else '')
        + f'\n  {settings.FRONTEND_URL}{_path(post)}'
        for post in posts
    )
    subject = _('New on Reptilian this week')
    body = (
        _('Here are the newest listings on the Reptilian marketplace:') + '\n\n' + lines + '\n\n'
        + _('See everything: %(url)s') % {'url': f'{settings.FRONTEND_URL}/marketplace'} + '\n\n'
        + _('You get this email because you asked for it. Turn it off in Settings: %(url)s') % {'url': f'{settings.FRONTEND_URL}/settings'}
    )
    return subject, body


def send_all(now=None):
    """Send the week's email to each opted-in account that is due. Returns how many were sent."""
    now = now or timezone.now()
    due = Account.objects.filter(weekly_digest=True, is_active=True, email_verified=True).filter(
        Q(weekly_digest_sent_at__isnull=True) | Q(weekly_digest_sent_at__lte=now - RESEND_AFTER),
    ).order_by('weekly_digest_sent_at', 'pk')
    sent = 0
    for account in due[:settings.WEEKLY_DIGEST_MAX_PER_RUN]:
        posts = new_listings(now - WEEK, settings.WEEKLY_DIGEST_LISTINGS, exclude_account=account)
        if not posts:
            # A quiet week: nothing to send, and nothing gained by trying again before next week.
            Account.objects.filter(pk=account.pk).update(weekly_digest_sent_at=now)
            continue
        send_notification([account.email], lambda posts=posts: _email(posts))
        Account.objects.filter(pk=account.pk).update(weekly_digest_sent_at=now)
        sent += 1
    return sent
