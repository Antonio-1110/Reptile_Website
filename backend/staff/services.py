"""
What staff can do from the staff page, each written once and logged. Views stay thin; the admin's
own actions keep working alongside (they call the same app services underneath).
"""
from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework.exceptions import ValidationError

from account.models import Account
from alerts.services import notify
from post import moderation
from post.models import Report

from .models import StaffAction


def log(actor, action, summary, target=None, reason=''):
    return StaffAction.objects.create(
        actor=actor,
        action=action,
        target_type=target._meta.label_lower if target is not None else '',
        target_id=target.pk if target is not None else None,
        summary=summary[:300],
        reason=reason or '',
    )


def _report_field(post):
    return 'live_animal_post' if post._meta.model_name == 'liveanimalpost' else 'equipment_post'


@transaction.atomic
def moderate_listing(post, decision, actor, reason=''):
    """
    Close a listing's pending reports. `decision`: 'hide' (hide it, reports resolved), 'hide_warn'
    (also tell the seller why), 'dismiss' (nothing wrong; unhide it if reports had hidden it).
    """
    reports = Report.objects.filter(**{_report_field(post): post})
    if decision in ('hide', 'hide_warn'):
        moderation.set_hidden(post, True)
        moderation.review_reports(reports, Report.Status.RESOLVED, actor, reason)
        if decision == 'hide_warn':
            title = post.title
            notify([post.account], lambda: (
                _('Your listing "%(title)s" was hidden') % {'title': title},
                (_('Our team hid it after reviewing reports. Reason: %(reason)s') % {'reason': reason}) if reason
                else _('Our team hid it after reviewing reports.'),
            ), email=True)
    elif decision == 'dismiss':
        if post.is_hidden:
            moderation.set_hidden(post, False)
        moderation.review_reports(reports, Report.Status.DISMISSED, actor, reason)
    else:
        raise ValidationError({'decision': [_('Choose hide, hide and warn, or dismiss.')]})
    log(actor, f'listing.{decision}', f'{decision} "{post.title}" by {post.account.username}', post, reason)


@transaction.atomic
def moderate_wanted_ad(ad, decision, actor, reason=''):
    """Close a wanted ad's pending reports: 'hide' takes it off the list, 'dismiss' puts it back."""
    reports = Report.objects.filter(wanted_ad=ad)
    if decision == 'hide':
        ad.is_hidden = True
        moderation.review_reports(reports, Report.Status.RESOLVED, actor, reason)
    elif decision == 'dismiss':
        ad.is_hidden = False
        moderation.review_reports(reports, Report.Status.DISMISSED, actor, reason)
    else:
        raise ValidationError({'decision': [_('Choose hide or dismiss.')]})
    ad.save(update_fields=['is_hidden'])
    log(actor, f'wanted.{decision}', f'{decision} wanted ad "{ad.title}" by {ad.account.username}', ad, reason)


@transaction.atomic
def set_listing_hidden(post, hidden, actor, reason=''):
    moderation.set_hidden(post, hidden)
    log(actor, 'listing.hide' if hidden else 'listing.unhide', f'{"Hid" if hidden else "Unhid"} "{post.title}"', post, reason)


@transaction.atomic
def set_staff_pick(post, picked, actor):
    post.is_staff_pick = picked
    post.save(update_fields=['is_staff_pick', 'updated_at'])
    log(actor, 'listing.pick' if picked else 'listing.unpick', f'{"Picked" if picked else "Unpicked"} "{post.title}"', post)


@transaction.atomic
def suspend(account, actor, reason):
    if account.is_staff:
        raise ValidationError({'detail': _('Staff accounts can\'t be suspended here.')})
    if not reason.strip():
        raise ValidationError({'reason': [_('Say why the account is suspended.')]})
    account.is_active = False
    account.suspended_at = timezone.now()
    account.suspension_reason = reason.strip()
    account.save(update_fields=['is_active', 'suspended_at', 'suspension_reason', 'updated_at'])
    # Sign them out everywhere: their refresh tokens stop working.
    from rest_framework_simplejwt.token_blacklist.models import BlacklistedToken, OutstandingToken
    for token in OutstandingToken.objects.filter(user=account):
        BlacklistedToken.objects.get_or_create(token=token)
    log(actor, 'account.suspend', f'Suspended {account.username}', account, reason)


@transaction.atomic
def unsuspend(account, actor, reason=''):
    account.is_active = True
    account.suspended_at = None
    account.suspension_reason = ''
    account.save(update_fields=['is_active', 'suspended_at', 'suspension_reason', 'updated_at'])
    log(actor, 'account.unsuspend', f'Lifted the suspension of {account.username}', account, reason)


PLANS = {
    'hobbyist': (Account.AccountType.HOBBYIST, False),
    'commercial': (Account.AccountType.COMMERCIAL, False),
    'pro': (Account.AccountType.COMMERCIAL, True),
}


@transaction.atomic
def set_plan(account, plan, actor, reason=''):
    if plan not in PLANS:
        raise ValidationError({'plan': [_('Choose hobbyist, commercial or pro.')]})
    account.account_type, account.is_paid_account = PLANS[plan]
    account.save(update_fields=['account_type', 'is_paid_account', 'updated_at'])
    log(actor, 'account.plan', f'Set {account.username} to {plan}', account, reason)


@transaction.atomic
def set_verified(account, verified, actor, reason=''):
    account.verified_seller = verified
    account.save(update_fields=['verified_seller', 'updated_at'])
    log(actor, 'account.verify' if verified else 'account.unverify', f'{"Verified" if verified else "Unverified"} {account.username}', account, reason)
    if verified:
        notify([account], lambda: (_('Your account is now verified'), _('A verified badge now shows on your listings and profile.')), link='/settings')


@transaction.atomic
def clear_strikes(account, actor, reason):
    from auction.models import BiddingStrike
    cleared = BiddingStrike.objects.filter(account=account, cleared_at__isnull=True).update(
        cleared_at=timezone.now(), cleared_reason=reason[:300],
    )
    log(actor, 'account.clear_strikes', f'Cleared {cleared} strike(s) of {account.username}', account, reason)
    return cleared
