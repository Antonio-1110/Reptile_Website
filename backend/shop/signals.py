from django.core.files.storage import default_storage
from django.db.models.signals import post_delete
from django.dispatch import receiver

from .models import BreedingAnimal, Shop


def delete_stored(name):
    if name:
        default_storage.delete(name)


# Runs for cascades too (deleting an account), so its shop images go with it.
@receiver(post_delete, sender=Shop)
def delete_banner(sender, instance, **kwargs):
    delete_stored(instance.banner)


@receiver(post_delete, sender=BreedingAnimal)
def delete_animal_photo(sender, instance, **kwargs):
    delete_stored(instance.photo)
