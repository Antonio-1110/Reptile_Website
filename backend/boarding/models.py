"""
Boarding (寄養): keepers offer to look after other people's reptiles while they travel. A sitter's
offer shows their city, district, what they take and a price note; owners send a private request with
their dates. Contact details are swapped only when the sitter accepts, the same rule as a sale, so an
offer page never becomes a list of phone numbers. The site takes no money and isn't a party to the
arrangement.
"""
from django.db import models

from account.models import Account
from post.models import BasePost

ANIMAL_GROUPS = ('snakes', 'lizards', 'geckos', 'turtles', 'amphibians', 'invertebrates')


class BoardingOffer(models.Model):
    class CareAt(models.TextChoices):
        SITTER = 'sitter', "At the sitter's home"
        OWNER = 'owner', "Visits to the owner's home"
        BOTH = 'both', 'Either'

    # One offer per keeper: they edit it, or switch it off while they're away themselves.
    account = models.OneToOneField(Account, on_delete=models.CASCADE, related_name='boarding_offer')
    city = models.CharField(max_length=5, choices=BasePost.Locations.choices)
    area = models.CharField(max_length=60, blank=True)
    animal_groups = models.JSONField(default=list)
    care_at = models.CharField(max_length=10, choices=CareAt.choices, default=CareAt.SITTER)
    # Free text, so sitters can price by day, by animal or by visit: "NT$100 a day per enclosure".
    price_note = models.CharField(max_length=80, blank=True)
    max_animals = models.PositiveSmallIntegerField(default=3)
    description = models.TextField(blank=True, max_length=1500)
    is_active = models.BooleanField(default=True)
    is_hidden = models.BooleanField(default=False, help_text='Hidden by staff')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at', '-id']

    def __str__(self):
        return f'{self.account} ({self.city})'


class BoardingRequest(models.Model):
    class Status(models.TextChoices):
        PENDING = 'pending', 'Waiting for the sitter'
        ACCEPTED = 'accepted', 'Accepted'
        DECLINED = 'declined', 'Declined'
        CANCELLED = 'cancelled', 'Cancelled'

    offer = models.ForeignKey(BoardingOffer, on_delete=models.CASCADE, related_name='requests')
    owner = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='boarding_requests')
    animals = models.CharField(max_length=200, help_text='e.g. Two leopard geckos and a corn snake')
    start_date = models.DateField()
    end_date = models.DateField()
    message = models.TextField(blank=True, max_length=1000)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    responded_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.CheckConstraint(condition=models.Q(end_date__gte=models.F('start_date')), name='boarding_ends_after_start'),
        ]
