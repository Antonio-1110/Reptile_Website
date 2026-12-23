"""
A seller's shop page: the extras on their public seller page that let a breeder present themselves,
a banner, their story and the animals they breed from. The page itself is the seller profile
(/api/v1/sellers/<id>/ or /sellers/by-username/<name>/), so it follows the same rule: only accounts that
have listed something have a public one.

Images are stored by storage name (not URL) and turned into URLs when served; signals.py removes the
files with the rows.
"""
from django.conf import settings
from django.db import models

STORY_MAX_LENGTH = 2000


class Shop(models.Model):
    account = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='shop')
    story = models.TextField(blank=True, max_length=STORY_MAX_LENGTH)
    banner = models.CharField(max_length=255, blank=True, help_text='Storage name of the banner image')
    updated_at = models.DateTimeField(auto_now=True)

    def __str__(self):
        return f'Shop of {self.account}'


class BreedingAnimal(models.Model):
    """
    An animal a breeder keeps and breeds from (種公/種母), shown on their shop page. Not for sale and not
    a listing, so it has no price and never appears in the marketplace.
    """
    class Sex(models.TextChoices):
        MALE = 'male', 'Male'
        FEMALE = 'female', 'Female'
        UNKNOWN = 'unknown', 'Unknown'

    account = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='breeding_animals')
    name = models.CharField(max_length=60)
    # Free text rather than the Species table: these are display only, and a breeder's own wording
    # ("Leopard gecko, Tremper line") is fine here.
    species = models.CharField(max_length=100, blank=True)
    morph = models.CharField(max_length=150, blank=True)
    sex = models.CharField(max_length=10, choices=Sex.choices, default=Sex.UNKNOWN)
    note = models.CharField(max_length=300, blank=True)
    photo = models.CharField(max_length=255, blank=True, help_text='Storage name of the photo')
    position = models.PositiveIntegerField(default=0)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['position', 'id']

    def __str__(self):
        return self.name
