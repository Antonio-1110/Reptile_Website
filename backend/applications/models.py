from django.conf import settings
from django.db import models
from django.db.models import Q


class SellerApplication(models.Model):
    """
    A seller asking for a Commercial (or Pro) plan. Plans can't be paid for online yet, so staff grant
    them by hand; this replaces asking by email and gives staff what they need to decide (who the
    seller is and where their animals can be seen). Only the applicant and staff ever see it.
    """

    class Plan(models.TextChoices):
        COMMERCIAL = 'commercial', 'Commercial'
        PRO = 'pro', 'Commercial Pro'

    class Status(models.TextChoices):
        PENDING = 'pending', 'Pending'
        APPROVED = 'approved', 'Approved'
        DECLINED = 'declined', 'Declined'

    account = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='seller_applications',
    )
    plan = models.CharField(max_length=20, choices=Plan.choices)
    shop_name = models.CharField(max_length=100, help_text='The breeder or shop name buyers know them by.')
    animals = models.TextField(max_length=1000, help_text='What they keep, breed or sell, in their words.')
    links = models.CharField(
        max_length=300, blank=True,
        help_text='Where staff can see their animals: a Facebook page, Instagram, website or LINE group.',
    )
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    # Shown to the applicant when an application is declined, so they know what to change.
    decline_reason = models.TextField(blank=True, max_length=500)
    created_at = models.DateTimeField(auto_now_add=True)
    decided_at = models.DateTimeField(null=True, blank=True)
    decided_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, related_name='+',
    )

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            # One open application at a time keeps the review queue honest and stops repeat submissions.
            models.UniqueConstraint(
                fields=['account'], condition=Q(status='pending'), name='one_pending_seller_application',
            ),
        ]

    def __str__(self):
        return f'{self.account} → {self.get_plan_display()} ({self.get_status_display()})'
