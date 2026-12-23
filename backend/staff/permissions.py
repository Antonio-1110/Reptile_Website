"""
Who may use the staff API: staff accounts that have passed the second sign-in step. Passing it gives
a signed "staff session" token (sent back as the X-Staff-Session header) valid for a few hours, so a
stolen password alone, or a stolen JWT alone, isn't enough to act as staff.
"""
from django.conf import settings
from django.core import signing
from django.utils.translation import gettext_lazy as _
from rest_framework.permissions import BasePermission

SALT = 'staff-session'
HEADER = 'HTTP_X_STAFF_SESSION'


def issue_session(account):
    return signing.dumps({'account': account.pk}, salt=SALT)


def has_session(request):
    if not settings.STAFF_REQUIRE_2FA:
        return True
    token = request.META.get(HEADER, '')
    if not token:
        return False
    try:
        data = signing.loads(token, salt=SALT, max_age=settings.STAFF_SESSION_HOURS * 3600)
    except signing.BadSignature:
        return False
    return data.get('account') == request.user.pk


class IsStaff(BasePermission):
    """A signed-in staff account (the two-step setup endpoints only need this)."""

    def has_permission(self, request, view):
        return bool(request.user and request.user.is_authenticated and request.user.is_staff and request.user.is_active)


class IsStaffWithSession(IsStaff):
    message = _('Confirm your sign-in code to use the staff page.')
    code = 'staff_session_required'

    def has_permission(self, request, view):
        return super().has_permission(request, view) and has_session(request)
