"""
Repeat orders for feeders: a keeper who buys the same box of crickets or bag of frozen mice every few
weeks asks the seller to set it up once. When the seller accepts, both see each other's contact
details (like a reservation) and both get a reminder on each delivery day. The site takes no payment;
it keeps the rhythm so neither side has to remember.
"""
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from account.models import Account
from post.models import EquipmentPost


class RepeatOrder(models.Model):
    class Status(models.TextChoices):
        REQUESTED = 'requested', 'Waiting for the seller'
        ACTIVE = 'active', 'Active'
        PAUSED = 'paused', 'Paused'
        DECLINED = 'declined', 'Declined'
        CANCELLED = 'cancelled', 'Cancelled'

    buyer = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='repeat_orders')
    seller = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='repeat_orders_received')
    equipment_post = models.ForeignKey(EquipmentPost, on_delete=models.SET_NULL, null=True, blank=True, related_name='repeat_orders')
    # The listing's title when ordered, so the order still makes sense if the listing goes.
    title = models.CharField(max_length=200)
    quantity = models.CharField(max_length=100, help_text='e.g. 100 medium crickets')
    every_days = models.PositiveSmallIntegerField(validators=[MinValueValidator(7), MaxValueValidator(60)])
    next_due = models.DateField()
    note = models.CharField(max_length=300, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.REQUESTED)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['next_due', 'id']
        indexes = [models.Index(fields=['status', 'next_due'], name='repeat_order_due_idx')]
        constraints = [models.CheckConstraint(condition=~models.Q(buyer=models.F('seller')), name='no_repeat_order_from_yourself')]

    def __str__(self):
        return f'{self.buyer} ← {self.seller}: {self.quantity}'
