"""
Wanted ads: a buyer says what they're looking for, and sellers who have it reply. Replies go to the
buyer only (as an alert and on the ad); no one's contact details are published. A seller usually
points the buyer at one of their listings, where the normal inquiry flow takes over.
"""
from django.db import models

from account.models import Account
from post.models import BasePost, EquipmentPost, LiveAnimalPost, Species


class WantedAd(models.Model):
    class Status(models.TextChoices):
        OPEN = 'open', 'Open'
        CLOSED = 'closed', 'Closed'

    account = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='wanted_ads')
    title = models.CharField(max_length=120)
    description = models.TextField(blank=True, max_length=2000)
    species = models.ForeignKey(Species, on_delete=models.SET_NULL, null=True, blank=True, related_name='wanted_ads')
    budget_max = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    location = models.CharField(max_length=5, choices=BasePost.Locations.choices, default=BasePost.Locations.OTH)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN)
    # Hidden by staff (or the account was suspended): off the public list.
    is_hidden = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [models.Index(fields=['status', '-created_at'], name='wanted_open_newest')]

    def __str__(self):
        return self.title


class WantedReply(models.Model):
    ad = models.ForeignKey(WantedAd, on_delete=models.CASCADE, related_name='replies')
    seller = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='wanted_replies')
    message = models.TextField(max_length=1000)
    live_animal_post = models.ForeignKey(LiveAnimalPost, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    equipment_post = models.ForeignKey(EquipmentPost, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']
        constraints = [
            models.UniqueConstraint(fields=['ad', 'seller'], name='one_wanted_reply_per_seller'),
            models.CheckConstraint(
                condition=models.Q(live_animal_post__isnull=True) | models.Q(equipment_post__isnull=True),
                name='wanted_reply_one_listing',
            ),
        ]

    @property
    def post(self):
        return self.live_animal_post or self.equipment_post
