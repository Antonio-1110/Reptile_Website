"""
Records listing events from model signals, so every path that changes a listing (the API, the admin,
an auction sale, deleting an account) is covered without each one remembering to.
"""
from django.db.models.signals import post_delete, post_save, pre_save
from django.dispatch import receiver

from post.models import ContactRequest, EquipmentPost, Favorite, LiveAnimalPost, SavedSearch

from . import services
from .models import ListingEvent

WATCHED_FIELDS = {'status', 'price'}
STATUS_EVENTS = {
    'available': ListingEvent.Kind.AVAILABLE,
    'reserved': ListingEvent.Kind.RESERVED,
    'sold': ListingEvent.Kind.SOLD,
    'expired': ListingEvent.Kind.EXPIRED,
}


@receiver(pre_save, sender=LiveAnimalPost)
@receiver(pre_save, sender=EquipmentPost)
def remember_previous_state(sender, instance, update_fields=None, **kwargs):
    instance._market_previous = None
    if instance.pk is None or (update_fields is not None and not WATCHED_FIELDS & set(update_fields)):
        return
    instance._market_previous = sender.objects.filter(pk=instance.pk).values('status', 'price').first()


@receiver(post_save, sender=LiveAnimalPost)
@receiver(post_save, sender=EquipmentPost)
def record_listing_change(sender, instance, created, raw=False, **kwargs):
    if raw:  # loading fixtures
        return
    if created:
        services.record_listing_event(instance, ListingEvent.Kind.LISTED)
        return
    previous = getattr(instance, '_market_previous', None)
    if not previous:
        return
    if previous['price'] != instance.price:
        services.record_listing_event(instance, ListingEvent.Kind.PRICE_CHANGED, previous_price=previous['price'])
    if previous['status'] != instance.status and instance.status in STATUS_EVENTS:
        services.record_listing_event(instance, STATUS_EVENTS[instance.status])


@receiver(post_delete, sender=LiveAnimalPost)
@receiver(post_delete, sender=EquipmentPost)
def record_listing_deleted(sender, instance, **kwargs):
    services.record_listing_event(instance, ListingEvent.Kind.DELETED, keep_links=False)


@receiver(post_save, sender=Favorite)
@receiver(post_save, sender=ContactRequest)
def record_buyer_interest(sender, instance, created, raw=False, **kwargs):
    if created and not raw:
        kind = ListingEvent.Kind.FAVORITED if sender is Favorite else ListingEvent.Kind.INQUIRED
        services.record_listing_event(instance.post, kind)


@receiver(post_save, sender=SavedSearch)
def record_saved_search(sender, instance, created, raw=False, **kwargs):
    if created and not raw:
        services.record_saved_search(instance)
