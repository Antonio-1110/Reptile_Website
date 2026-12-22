"""
Sending text messages (phone verification codes). settings.SMS_BACKEND names the class; a production
backend for a real provider implements the same `send(phone, message)`, taking the number in E.164 form
(+8869XXXXXXXX).
"""
import logging

from django.conf import settings
from django.utils.module_loading import import_string

logger = logging.getLogger(__name__)


class ConsoleSMSBackend:
    """Development only: logs the message instead of sending it, so codes appear in the server log."""

    def send(self, phone, message):
        logger.warning('SMS to %s: %s', phone, message)


class LocMemSMSBackend:
    """For tests: keeps sent messages in `outbox` as (phone, message) pairs."""
    outbox = []

    def send(self, phone, message):
        LocMemSMSBackend.outbox.append((phone, message))


def send_sms(phone, message):
    import_string(settings.SMS_BACKEND)().send(phone, message)
