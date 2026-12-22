"""
Seller applications: a seller asks for a Commercial or Pro plan, staff decide in the admin. Granting a
plan stays a staff action (AGENTS.md §3): nothing here lets an account change its own plan.
"""
from django.conf import settings
from django.core.mail import mail_admins
from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework.exceptions import ValidationError

from account.models import Account
from alerts.services import notify

from .models import SellerApplication

# Plans in upgrade order (Account.plan names), so an application can only ask for a bigger one.
PLAN_ORDER = ['hobbyist', 'commercial', 'pro']


def plan_name(plan):
    return _('Commercial Pro') if plan == SellerApplication.Plan.PRO else _('Commercial')


def submit(account, plan, shop_name, animals, links=''):
    """Record an application and tell staff. Refused if the plan isn't an upgrade or one is already open."""
    if PLAN_ORDER.index(plan) <= PLAN_ORDER.index(account.plan):
        raise ValidationError({'plan': [_('Your account already has this plan or a bigger one.')]})
    if account.seller_applications.filter(status=SellerApplication.Status.PENDING).exists():
        raise ValidationError({'detail': _('You already have an application waiting for review.')})
    application = SellerApplication.objects.create(
        account=account, plan=plan, shop_name=shop_name.strip(), animals=animals.strip(), links=links.strip(),
    )
    transaction.on_commit(lambda: mail_admins(
        f'Seller application: {account.username} wants {application.get_plan_display()}',
        f'Shop: {application.shop_name}\n'
        f'Animals: {application.animals}\n'
        f'Links: {application.links or "(none)"}\n\n'
        'Approve or decline it in the admin: Seller applications.',
        fail_silently=True,
    ))
    return application


def approve(application, staff):
    """Give the applicant the plan they asked for (never a downgrade) and tell them. False if already decided."""
    with transaction.atomic():
        application = SellerApplication.objects.select_for_update().get(pk=application.pk)
        if application.status != SellerApplication.Status.PENDING:
            return False
        account = Account.objects.select_for_update().get(pk=application.account_id)
        if PLAN_ORDER.index(application.plan) > PLAN_ORDER.index(account.plan):
            account.account_type = Account.AccountType.COMMERCIAL
            account.is_paid_account = application.plan == SellerApplication.Plan.PRO
            account.save(update_fields=['account_type', 'is_paid_account', 'updated_at'])
        _decide(application, SellerApplication.Status.APPROVED, staff)
    name = application.plan
    notify([account], lambda: (
        _('Your %(plan)s account is ready') % {'plan': plan_name(name)},
        _('We approved your application. Your new listing and photo limits apply now.')
        + f'\n\n{settings.FRONTEND_URL}/upgrade',
    ), link='/upgrade', email=True)
    return True


def decline(application, staff):
    """Decline with the reason staff typed (it's shown to the applicant). False if already decided."""
    with transaction.atomic():
        application = SellerApplication.objects.select_for_update().get(pk=application.pk)
        if application.status != SellerApplication.Status.PENDING:
            return False
        _decide(application, SellerApplication.Status.DECLINED, staff)
    reason = application.decline_reason.strip()
    notify([application.account], lambda: (
        _('About your seller application'),
        (_('We couldn\'t approve your application this time. Reason: %(reason)s') % {'reason': reason}
         if reason else _('We couldn\'t approve your application this time.'))
        + ' ' + _('You can send a new one from the upgrade page.')
        + f'\n\n{settings.FRONTEND_URL}/upgrade',
    ), link='/upgrade')
    return True


def _decide(application, status, staff):
    application.status = status
    application.decided_at = timezone.now()
    application.decided_by = staff
    application.save(update_fields=['status', 'decided_at', 'decided_by'])
