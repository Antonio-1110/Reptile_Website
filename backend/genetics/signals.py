from django.db.models.signals import post_delete, post_save
from django.dispatch import receiver

from post import search
from post.models import LiveAnimalPost

from . import lookup
from .models import Gene, GeneAlias


@receiver(post_save, sender=Gene)
@receiver(post_delete, sender=Gene)
@receiver(post_save, sender=GeneAlias)
@receiver(post_delete, sender=GeneAlias)
def reindex_after_catalog_change(sender, instance, raw=False, **kwargs):
    species_id = instance.species_id if sender is Gene else Gene.objects.filter(pk=instance.gene_id).values_list('species_id', flat=True).first()
    lookup.forget(species_id)
    search.forget_vocabulary()
    if not raw and species_id:
        # Listings of the species may now be found by a new name (or no longer by an old one).
        search.refresh(LiveAnimalPost.objects.filter(species_id=species_id).exclude(genetics=''))
