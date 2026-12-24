"""
Passport rules: limits, clutches, logging for many animals at once, and handing a passport to its
new keeper. Views and serializers call these rather than changing ownership themselves.
"""
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework.exceptions import PermissionDenied, ValidationError

from alerts.services import notify

from .models import Passport, PassportEntry, PassportTransfer


def check_room_for(account, count=1):
    """Refuse when `count` more passports would take the account past PASSPORT_MAX_PER_ACCOUNT."""
    limit = settings.PASSPORT_MAX_PER_ACCOUNT
    if Passport.objects.filter(owner=account).count() + count > limit:
        raise ValidationError({'detail': _('You can keep up to %(count)s animal passports.') % {'count': limit}})


def has_changed_hands(passport):
    return passport.transfers.filter(claimed_at__isnull=False).exists()


@transaction.atomic
def create_clutch(owner, fields, count, name_prefix=''):
    """
    `count` siblings in one go, all bred by `owner`, sharing parents, species and hatch date. Named
    "<prefix>-1", "<prefix>-2"… so the breeder can match them to their tubs; sex and genes are filled
    in later as each hatchling is sexed and proven.
    """
    check_room_for(owner, count)
    passports = [
        Passport(owner=owner, bred_by=owner, name=f'{name_prefix}-{number}' if name_prefix else '', **fields)
        for number in range(1, count + 1)
    ]
    for passport in passports:
        passport.save()
    return passports


@transaction.atomic
def log_for_many(owner, codes, entry_fields):
    """The same entry (a feeding day, a shed) on each of the owner's passports in `codes`."""
    passports = list(Passport.objects.filter(owner=owner, code__in=set(codes)))
    if len(passports) != len(set(codes)):
        raise ValidationError({'codes': [_('Some of these animals are not yours, or no longer exist.')]})
    PassportEntry.objects.bulk_create([
        PassportEntry(passport=passport, recorded_by=owner, **entry_fields) for passport in passports
    ])
    return passports


def start_transfer(passport, account):
    """A fresh hand-over link for the buyer; any earlier unclaimed link stops working."""
    if passport.owner_id != account.pk:
        raise PermissionDenied(_('Only the keeper can hand this passport over.'))
    with transaction.atomic():
        passport.transfers.filter(claimed_at__isnull=True).delete()
        return PassportTransfer.objects.create(
            passport=passport, from_account=account,
            expires_at=timezone.now() + timedelta(days=settings.PASSPORT_TRANSFER_DAYS),
        )


def cancel_transfer(passport, account):
    if passport.owner_id != account.pk:
        raise PermissionDenied(_('Only the keeper can hand this passport over.'))
    passport.transfers.filter(claimed_at__isnull=True).delete()


def open_transfer(token):
    """The unclaimed, unexpired transfer for a link, or a 400 that says why it can't be used."""
    transfer = PassportTransfer.objects.select_related('passport__owner', 'passport__species').filter(token=token).first()
    if transfer is None or transfer.claimed_at is not None:
        raise ValidationError({'detail': _('This hand-over link has already been used or was cancelled.')})
    if transfer.expires_at <= timezone.now():
        raise ValidationError({'detail': _('This hand-over link has expired. Ask the seller for a new one.')})
    return transfer


def claim(token, account):
    """The signed-in buyer takes over the passport. The log, parents and breeder credit stay as they are."""
    with transaction.atomic():
        transfer = open_transfer(token)
        transfer = PassportTransfer.objects.select_for_update().get(pk=transfer.pk)
        if transfer.claimed_at is not None:
            raise ValidationError({'detail': _('This hand-over link has already been used or was cancelled.')})
        passport = Passport.objects.select_for_update().get(pk=transfer.passport_id)
        if passport.owner_id == account.pk:
            raise ValidationError({'detail': _('This passport is already yours.')})
        check_room_for(account)
        previous_owner = passport.owner
        _move(passport, transfer, account)
    label = str(passport)
    transaction.on_commit(lambda: notify([previous_owner], lambda: (
        _('%(buyer)s accepted the passport for %(animal)s') % {'buyer': account.username, 'animal': label},
        _('Its log and your breeder credit go with it.'),
    ), link=f'/passports/{passport.code}'))
    return passport


def hand_over_for_sale(post, buyer, clutch_animal=None):
    """
    A sale completed on the site (an auction order, or a deal both sides confirmed): the seller's
    passports for that listing go to the buyer without a link, since the sale already proves who bought
    it. For one animal of a clutch, only that animal's passports move. Call inside the sale's transaction.
    """
    passports = Passport.objects.select_for_update().filter(live_animal_post=post, owner_id=post.account_id)
    if clutch_animal is not None:
        passports = passports.filter(clutch_animal=clutch_animal)
    passports = list(passports)
    for passport in passports:
        passport.transfers.filter(claimed_at__isnull=True).delete()
        transfer = PassportTransfer.objects.create(
            passport=passport, from_account_id=post.account_id, expires_at=timezone.now(),
        )
        _move(passport, transfer, buyer)
    if passports:
        code = passports[0].code
        transaction.on_commit(lambda: notify([buyer], lambda: (
            _('The animal passport is now yours'),
            _('Keep logging feedings and sheds on it. It stays with the animal if you ever sell it on.'),
        ), link=f'/passports/{code}'))
    return passports


def _move(passport, transfer, account):
    transfer.to_account = account
    transfer.claimed_at = timezone.now()
    transfer.save(update_fields=['to_account', 'claimed_at'])
    passport.owner = account
    passport.save(update_fields=['owner', 'updated_at'])
