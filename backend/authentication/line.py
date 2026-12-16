"""Signing in with LINE (LINE Login v2.1, OpenID Connect).

The browser sends the person to LINE's authorize page with a random `state` and `nonce` it keeps in
sessionStorage; LINE sends them back to the site's callback page with a one-time `code`, which the
frontend posts here with the `redirect_uri` and `nonce`. The server swaps the code for an ID token
(that needs the channel secret, so it can't happen in the browser) and checks the token: LINE signs web
login ID tokens with HS256 using the channel secret, so checking the signature, audience, issuer, expiry
and nonce proves LINE issued it to this channel, for this sign-in attempt, for this person.

Unlike Google, a LINE identity never takes over an existing account by matching an email address: LINE
only shares an email with channels that applied for it, and doesn't say whether it was confirmed. Someone
who already has an account links LINE from their settings while signed in (the view passes `account`).
"""
import json
import re
import urllib.error
import urllib.parse
import urllib.request

import jwt
from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction

from account.usernames import username_taken

LINE_TOKEN_URL = 'https://api.line.me/oauth2/v2.1/token'
LINE_ISSUER = 'https://access.line.me'

Account = get_user_model()


class LineLoginError(Exception):
    pass


class LineAlreadyLinked(Exception):
    """The LINE account is already linked to a different Reptilian account."""


def enabled():
    return bool(settings.LINE_CHANNEL_ID and settings.LINE_CHANNEL_SECRET)


def exchange_code(code, redirect_uri):
    """Swap the authorization code for LINE's token response (a dict holding `id_token`)."""
    body = urllib.parse.urlencode({
        'grant_type': 'authorization_code',
        'code': code,
        'redirect_uri': redirect_uri,
        'client_id': settings.LINE_CHANNEL_ID,
        'client_secret': settings.LINE_CHANNEL_SECRET,
    }).encode()
    request = urllib.request.Request(
        LINE_TOKEN_URL, data=body, headers={'Content-Type': 'application/x-www-form-urlencoded'},
    )
    try:
        with urllib.request.urlopen(request, timeout=10) as response:
            return json.loads(response.read())
    except (urllib.error.URLError, ValueError) as error:
        # An expired or reused code, a redirect_uri that isn't registered, or LINE being unreachable.
        raise LineLoginError(str(error)) from error


def verify_id_token(token, nonce):
    """The ID token's claims if LINE issued it to this channel for the sign-in that made `nonce`."""
    try:
        claims = jwt.decode(
            token, settings.LINE_CHANNEL_SECRET, algorithms=['HS256'],
            audience=settings.LINE_CHANNEL_ID, issuer=LINE_ISSUER,
            options={'require': ['exp', 'iat', 'sub', 'aud', 'iss']},
        )
    except jwt.PyJWTError as error:
        raise LineLoginError(str(error)) from error
    # Without the nonce check a token stolen from another sign-in could be replayed here.
    if not nonce or claims.get('nonce') != nonce:
        raise LineLoginError('nonce mismatch')
    return claims


def _new_username(name):
    base = re.sub(r'[^\w.+-]', '', (name or '').replace(' ', '_'))[:30] or 'keeper'
    username, n = base, 1
    while username_taken(username):
        n += 1
        username = f'{base}{n}'
    return username


@transaction.atomic
def account_for_line(claims, account=None):
    """
    The account the LINE identity signs in to. With `account` (someone signed in linking LINE from their
    settings) it is linked to that account; otherwise the account already linked, or a new one.
    Returns (account, created). Raises LineAlreadyLinked if the LINE identity belongs to someone else.
    """
    line_id = claims['sub']
    linked = Account.objects.select_for_update().filter(line_user_id=line_id).first()
    if account is not None:
        if linked is not None and linked.pk != account.pk:
            raise LineAlreadyLinked()
        account.line_user_id = line_id
        account.save(update_fields=['line_user_id'])
        return account, False
    if linked is not None:
        return linked, False

    email = (claims.get('email') or '').strip()
    if email and Account.objects.filter(email__iexact=email).exists():
        email = ''  # never attach an address another account uses (see the module docstring)
    # Nothing to confirm without an address; one LINE shared was confirmed to LINE when its user added it.
    new = Account(username=_new_username(claims.get('name')), email=email, email_verified=True)
    new.set_unusable_password()
    new.line_user_id = line_id
    new.save()
    return new, True
