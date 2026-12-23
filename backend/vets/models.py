from django.db import models

from post.models import BasePost


class VetClinic(models.Model):
    """A clinic that treats reptiles, for the public list at /vets. Staff keep the list in the admin.

    Keepers open this page when an animal is sick, so every entry needs a source a person can check
    (`source_url`) and the date someone last checked it (`checked_on`); a clinic that can't be
    re-checked should be unpublished rather than left up with stale details.
    """
    name_zh = models.CharField('Name (Chinese)', max_length=150)
    name_en = models.CharField('Name (English)', max_length=150, blank=True,
                               help_text="Only the clinic's own English name; leave blank if it has none")
    city = models.CharField(max_length=5, choices=BasePost.Locations.choices)
    address = models.CharField(max_length=200, blank=True, help_text='As the clinic writes it')
    phone = models.CharField(max_length=40, blank=True)
    website = models.URLField(blank=True)
    note_zh = models.CharField('Note (Chinese)', max_length=300, blank=True,
                               help_text='e.g. which reptiles, appointments only')
    note_en = models.CharField('Note (English)', max_length=300, blank=True)
    source_url = models.URLField(help_text='Where these details were checked (ideally the clinic\'s own page)')
    checked_on = models.DateField(help_text='When someone last checked these details against the source')
    is_published = models.BooleanField(default=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['city', 'name_zh', 'id']
        verbose_name = 'vet clinic'

    def __str__(self):
        return self.name_zh
