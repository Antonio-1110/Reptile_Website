"""
Hatch waitlists: a breeder announces a planned pairing (a hatch plan) and buyers queue for its babies
before the eggs hatch. Joining is free and holds no money (collecting money for sellers is on hold),
and no one's contact details are shared: when hatchlings are ready the breeder offers a spot to the
next buyer in line, usually pointing at a listing, and the normal inquiry flow takes over from there.
"""
from django.db import models

from account.models import Account
from post.models import BasePost, LiveAnimalPost, Species


class HatchPlan(models.Model):
    class Status(models.TextChoices):
        PLANNED = 'planned', 'Planned'
        LAID = 'laid', 'Eggs laid'
        HATCHED = 'hatched', 'Hatched'
        # The breeder stopped taking names (the clutch is spoken for, or the pairing didn't work).
        CLOSED = 'closed', 'Closed'

    account = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='hatch_plans')
    title = models.CharField(max_length=120)
    species = models.ForeignKey(Species, on_delete=models.SET_NULL, null=True, blank=True, related_name='hatch_plans')
    # The parents' genes as the breeder writes them ("Pastel het Pied"), like a listing's genetics.
    female = models.CharField(max_length=200)
    male = models.CharField(max_length=200)
    description = models.TextField(blank=True, max_length=2000)
    # Only the month matters; stored as its first day.
    expected_hatch = models.DateField(null=True, blank=True)
    price_from = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    price_to = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    location = models.CharField(max_length=5, choices=BasePost.Locations.choices, default=BasePost.Locations.OTH)
    # How many buyers may queue; empty means no limit.
    max_spots = models.PositiveSmallIntegerField(null=True, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PLANNED)
    # Hidden by staff: off the public list.
    is_hidden = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [models.Index(fields=['status', '-created_at'], name='hatch_plan_status_newest')]
        constraints = [
            models.CheckConstraint(
                condition=models.Q(price_from__isnull=True) | models.Q(price_to__isnull=True) | models.Q(price_to__gte=models.F('price_from')),
                name='hatch_plan_price_range',
            ),
        ]

    def __str__(self):
        return self.title

    @property
    def is_open(self):
        return self.status != self.Status.CLOSED


class WaitlistSpot(models.Model):
    class Status(models.TextChoices):
        WAITING = 'waiting', 'Waiting'
        # The breeder offered this buyer a hatchling; it's now between them on the listing.
        OFFERED = 'offered', 'Offered'
        # The breeder took the buyer off the list. The row stays so they can't simply rejoin.
        REMOVED = 'removed', 'Removed'

    plan = models.ForeignKey(HatchPlan, on_delete=models.CASCADE, related_name='spots')
    account = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='waitlist_spots')
    # What the buyer hopes for ("a female, pied if possible").
    note = models.CharField(max_length=300, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.WAITING)
    offer_message = models.TextField(max_length=1000, blank=True)
    live_animal_post = models.ForeignKey(LiveAnimalPost, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    offered_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']
        constraints = [models.UniqueConstraint(fields=['plan', 'account'], name='one_waitlist_spot_per_buyer')]

    def __str__(self):
        return f'{self.account} on {self.plan}'
