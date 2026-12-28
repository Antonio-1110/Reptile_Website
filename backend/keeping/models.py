"""
What keeping a species takes: how hard it is, how much room and handling it suits, and what a first
setup and a year of food cost. One profile per species, kept by staff in the admin (a migration fills
in the common ones). It feeds the "Which reptile suits me?" quiz and the setup cost on listings, so a
first-time buyer sees the whole cost before they fall for the animal.
"""
from django.db import models

from post.models import EquipmentPost, Species


class KeepingProfile(models.Model):
    class Level(models.TextChoices):
        BEGINNER = 'beginner', 'Good first reptile'
        INTERMEDIATE = 'intermediate', 'Some experience'
        ADVANCED = 'advanced', 'Experienced keepers'

    class Handling(models.TextChoices):
        LIKES = 'likes', 'Handles well, often'
        TOLERATES = 'tolerates', 'Short, calm handling'
        LOOK = 'look', 'Best watched, not held'

    class Space(models.TextChoices):
        SMALL = 'small', 'Small (up to 60 cm enclosure)'
        MEDIUM = 'medium', 'Medium (90-120 cm enclosure)'
        LARGE = 'large', 'Large (150 cm or a room)'

    class Active(models.TextChoices):
        DAY = 'day', 'Daytime'
        NIGHT = 'night', 'Night'
        DUSK = 'dusk', 'Dawn and dusk'

    class Diet(models.TextChoices):
        INSECTS = 'insects', 'Insects'
        RODENTS = 'rodents', 'Mice and rats (frozen)'
        PLANTS = 'plants', 'Greens and plants'
        OMNIVORE = 'omnivore', 'Insects and greens'
        PREPARED = 'prepared', 'Powdered diet and insects'
        FISH = 'fish', 'Pellets, fish and insects'

    species = models.OneToOneField(Species, on_delete=models.CASCADE, related_name='keeping_profile')
    level = models.CharField(max_length=20, choices=Level.choices)
    handling = models.CharField(max_length=20, choices=Handling.choices)
    space = models.CharField(max_length=10, choices=Space.choices)
    active = models.CharField(max_length=10, choices=Active.choices)
    diet = models.CharField(max_length=10, choices=Diet.choices)
    lifespan_years = models.PositiveSmallIntegerField(help_text='Typical lifespan in captivity')
    adult_length_cm = models.PositiveSmallIntegerField(help_text='Typical adult length, nose to tail')
    # Yearly food in NT$, a range: prices differ by shop, size and how much is bought at once.
    food_per_year_low = models.PositiveIntegerField()
    food_per_year_high = models.PositiveIntegerField()
    # One line on what makes it a good (or poor) fit, for the quiz result.
    note_en = models.CharField(max_length=200, blank=True)
    note_zh = models.CharField(max_length=200, blank=True)
    is_published = models.BooleanField(default=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['species__name']
        constraints = [
            models.CheckConstraint(condition=models.Q(food_per_year_high__gte=models.F('food_per_year_low')),
                                   name='keeping_food_range_ordered'),
        ]

    def __str__(self):
        return self.species.name

    def setup_range(self):
        items = list(self.setup_items.all())
        return sum(item.cost_low for item in items), sum(item.cost_high for item in items)


class SetupItem(models.Model):
    """One part of a first setup (the enclosure, its heating, ...), with a NT$ price range."""
    profile = models.ForeignKey(KeepingProfile, on_delete=models.CASCADE, related_name='setup_items')
    # The marketplace's equipment categories, so each line can link to used equipment for sale.
    category = models.CharField(max_length=20, choices=EquipmentPost.CategoryChoices.choices)
    # What to buy in that category for this species ("90 cm PVC enclosure").
    item_en = models.CharField(max_length=120)
    item_zh = models.CharField(max_length=120, blank=True)
    cost_low = models.PositiveIntegerField()
    cost_high = models.PositiveIntegerField()
    position = models.PositiveSmallIntegerField(default=0)

    class Meta:
        ordering = ['position', 'id']
        constraints = [
            models.CheckConstraint(condition=models.Q(cost_high__gte=models.F('cost_low')), name='setup_item_range_ordered'),
        ]

    def __str__(self):
        return self.item_en
