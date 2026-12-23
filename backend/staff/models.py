"""
The staff page's own records: what staff did (audit log), the site-wide banner, and each staff
member's sign-in code (two-step sign-in for the staff page).
"""
from django.conf import settings
from django.db import models


class StaffAction(models.Model):
    """One thing a staff member did from the staff page: append-only, never edited."""
    actor = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, related_name='staff_actions')
    action = models.CharField(max_length=60)
    target_type = models.CharField(max_length=40, blank=True)
    target_id = models.PositiveBigIntegerField(null=True, blank=True)
    # A short, human description written at the time (the target may be gone later).
    summary = models.CharField(max_length=300)
    reason = models.TextField(blank=True, max_length=1000)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [models.Index(fields=['target_type', 'target_id'], name='staff_action_target_idx')]

    def __str__(self):
        return f'{self.actor} {self.action}: {self.summary}'


class SiteBanner(models.Model):
    """A notice shown at the top of every page, in both languages. One row; inactive when blank."""
    class Level(models.TextChoices):
        INFO = 'info', 'Information'
        WARNING = 'warning', 'Warning'

    message_en = models.CharField(max_length=300, blank=True)
    message_zh = models.CharField(max_length=300, blank=True)
    level = models.CharField(max_length=10, choices=Level.choices, default=Level.INFO)
    active = models.BooleanField(default=False)
    ends_at = models.DateTimeField(null=True, blank=True, help_text='Stop showing it after this time')
    updated_at = models.DateTimeField(auto_now=True)

    @classmethod
    def current(cls):
        return cls.objects.order_by('pk').first() or cls(pk=1)


class Expo(models.Model):
    """A reptile expo for the public calendar (/expos). Staff add them in the admin."""
    name_en = models.CharField(max_length=150)
    name_zh = models.CharField(max_length=150, blank=True)
    starts_on = models.DateField()
    ends_on = models.DateField(null=True, blank=True, help_text='Leave blank for a one-day expo')
    city = models.CharField(max_length=5, blank=True, help_text='Location code, as on listings (TPE, TXG, ...)')
    venue = models.CharField(max_length=200, blank=True)
    url = models.URLField(blank=True, help_text="The organiser's page")
    is_published = models.BooleanField(default=True)

    class Meta:
        ordering = ['starts_on', 'id']
        constraints = [
            models.CheckConstraint(condition=models.Q(ends_on__isnull=True) | models.Q(ends_on__gte=models.F('starts_on')),
                                   name='expo_ends_after_start'),
        ]

    def __str__(self):
        return self.name_en


class StaffTwoFactor(models.Model):
    """A staff member's authenticator-app secret (RFC 6238 time-based codes)."""
    account = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='staff_two_factor')
    secret = models.CharField(max_length=64)
    confirmed_at = models.DateTimeField(null=True, blank=True)
    # The last time step used, so one code can't be replayed.
    last_step = models.BigIntegerField(default=0)
