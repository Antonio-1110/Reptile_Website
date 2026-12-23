"""
Phone verification by text message. A verified phone is one of the conditions for bidding on auctions
(auction/services.py bidding_status), and a number can be verified on only one account at a time, so a
bidder blocked for unpaid wins can't start over with a new account and the same phone.
"""
import hashlib
import hmac
import re
import secrets
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework.exceptions import ValidationError

from .models import Account, PhoneVerification
from .sms import send_sms

_TAIWAN_MOBILE = re.compile(r'09\d{8}')


def normalize_phone(raw):
    """A Taiwan mobile number as 09XXXXXXXX (accepts +886 9…, 886 9…, spaces and dashes), or None."""
    digits = re.sub(r'[\s\-().]', '', raw or '')
    if digits.startswith('+886'):
        digits = '0' + digits[4:]
    elif digits.startswith('886') and len(digits) == 12:
        digits = '0' + digits[3:]
    return digits if _TAIWAN_MOBILE.fullmatch(digits) else None


def _international(phone):
    return '+886' + phone[1:]


def _hash(code, verification_phone):
    # Keyed, so a leaked database row doesn't give the code away to anyone who can try a million hashes.
    key = settings.SECRET_KEY.encode()
    return hmac.new(key, f'{verification_phone}:{code}'.encode(), hashlib.sha256).hexdigest()


def _taken_by_other(account, phone):
    return Account.objects.filter(phone_number=phone, phone_verified_at__isnull=False).exclude(pk=account.pk).exists()


def send_code(account, raw_phone):
    """Text a 6-digit code to the number. Returns the normalized number."""
    phone = normalize_phone(raw_phone)
    if phone is None:
        raise ValidationError({'phone_number': [_('Enter a Taiwan mobile number, like 0912 345 678.')]})
    if account.phone_verified and account.phone_number == phone:
        raise ValidationError({'detail': _('This number is already verified.')})
    if _taken_by_other(account, phone):
        raise ValidationError({'phone_number': [_('This number is already verified on another account.')]})
    now = timezone.now()
    with transaction.atomic():
        # Lock the account row so two quick requests can't both pass the resend check.
        Account.objects.select_for_update().get(pk=account.pk)
        latest = PhoneVerification.objects.filter(account=account).order_by('-created_at').first()
        wait = settings.PHONE_CODE_RESEND_SECONDS
        if latest and (now - latest.created_at).total_seconds() < wait:
            raise ValidationError({'detail': _('Please wait a minute before asking for another code.')})
        code = f'{secrets.randbelow(10 ** 6):06d}'
        PhoneVerification.objects.filter(account=account).delete()
        PhoneVerification.objects.create(
            account=account, phone=phone, code_hash=_hash(code, phone),
            expires_at=now + timedelta(minutes=settings.PHONE_CODE_MINUTES),
        )
    send_sms(_international(phone), _('Your Reptilian verification code is %(code)s. It expires in %(minutes)s minutes.') % {
        'code': code, 'minutes': settings.PHONE_CODE_MINUTES,
    })
    return phone


def verify_code(account, code):
    """Check the code; on success the number becomes the account's verified phone."""
    code = re.sub(r'\s', '', str(code or ''))
    # Errors are raised after the transaction commits, so a wrong guess still counts as an attempt.
    error = None
    with transaction.atomic():
        verification = (
            PhoneVerification.objects.select_for_update().filter(account=account).order_by('-created_at').first()
        )
        if verification is None or verification.expires_at <= timezone.now():
            error = {'code': [_('This code has expired. Ask for a new one.')]}
        elif verification.attempts >= settings.PHONE_CODE_MAX_ATTEMPTS:
            error = {'code': [_('Too many wrong codes. Ask for a new one.')]}
        elif not hmac.compare_digest(verification.code_hash, _hash(code, verification.phone)):
            verification.attempts += 1
            verification.save(update_fields=['attempts'])
            error = {'code': [_('That code is not right. Check the text message and try again.')]}
        elif _taken_by_other(account, verification.phone):
            error = {'phone_number': [_('This number is already verified on another account.')]}
        else:
            verification.delete()
            account.phone_number = verification.phone
            account.phone_verified_at = timezone.now()
            account.save(update_fields=['phone_number', 'phone_verified_at', 'updated_at'])
    if error:
        raise ValidationError(error)
    return account
