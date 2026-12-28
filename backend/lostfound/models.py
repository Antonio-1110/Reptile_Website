"""
Lost and found: a keeper whose animal escaped (or who found a reptile somewhere) posts it, and keepers
who asked to hear about their city get a site alert. Posts show the city and district only, never an
address or contact details: people who think they can help send a private reply, and the poster
chooses whom to swap contact details with. That keeps scrapers and scammers ("I have your snake, send
money") from harvesting a worried owner's phone number.
"""
from django.db import models

from account.models import Account
from post.models import BasePost, Species


class LostFoundPost(models.Model):
    class Kind(models.TextChoices):
        LOST = 'lost', 'Lost'
        FOUND = 'found', 'Found'

    class Status(models.TextChoices):
        OPEN = 'open', 'Still looking'
        REUNITED = 'reunited', 'Reunited'
        CLOSED = 'closed', 'Closed'

    account = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='lost_found_posts')
    kind = models.CharField(max_length=10, choices=Kind.choices)
    species = models.ForeignKey(Species, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    # What it looks like, in a line: "Albino corn snake, about 1 m".
    animal = models.CharField(max_length=120)
    description = models.TextField(blank=True, max_length=2000)
    city = models.CharField(max_length=5, choices=BasePost.Locations.choices)
    # A district or neighbourhood ("大安區", "near Gongguan"). Never a street address.
    area = models.CharField(max_length=60, blank=True)
    happened_on = models.DateField()
    # Storage name of the one photo (shop/images.store_image), shown through its URL.
    photo = models.CharField(max_length=300, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN)
    is_hidden = models.BooleanField(default=False, help_text='Hidden by staff')
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']
        verbose_name = 'Lost and found post'
        indexes = [models.Index(fields=['status', 'city', '-created_at'], name='lostfound_open_city')]

    def __str__(self):
        return f'{self.get_kind_display()}: {self.animal}'


class LostFoundReply(models.Model):
    """A private message to the poster ("I think I saw it", "That's mine"). One per person and post."""
    post = models.ForeignKey(LostFoundPost, on_delete=models.CASCADE, related_name='replies')
    account = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='lost_found_replies')
    message = models.TextField(max_length=1000)
    # Set when the poster chose to swap contact details with this person; both then see each other's.
    contact_shared_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']
        verbose_name_plural = 'Lost and found replies'
        constraints = [models.UniqueConstraint(fields=['post', 'account'], name='one_lost_found_reply_each')]


class LostFoundWatch(models.Model):
    """A keeper who wants an alert when an animal is lost or found in this city."""
    account = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='lost_found_watches')
    city = models.CharField(max_length=5, choices=BasePost.Locations.choices)

    class Meta:
        constraints = [models.UniqueConstraint(fields=['account', 'city'], name='one_lost_found_watch_per_city')]
