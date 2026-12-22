"""
Structured genetics (issue #49): the genes (morphs) known for each species and how each is inherited.
Listings still type their genes as text ("Pastel/het Pied"); this catalog gives search the other
names of those genes, the editor its suggestions, and the pairing calculator its rules.
"""
from django.db import models

from post.models import Species


class Gene(models.Model):
    class Inheritance(models.TextChoices):
        RECESSIVE = 'recessive', 'Recessive'
        INCOMPLETE_DOMINANT = 'incomplete_dominant', 'Incomplete dominant (co-dominant)'
        DOMINANT = 'dominant', 'Dominant'
        # Selectively bred traits that don't follow simple odds (Tangerine, Harlequin): the calculator
        # can only say they may be passed on.
        LINE_BRED = 'line_bred', 'Line bred (polygenic)'

    species = models.ForeignKey(Species, on_delete=models.CASCADE, related_name='genes')
    name = models.CharField(max_length=60)
    inheritance = models.CharField(max_length=30, choices=Inheritance.choices)
    # What two copies of an incomplete dominant gene are called (Super Pastel, Blue-eyed Leucistic).
    super_form = models.CharField(max_length=80, blank=True)
    # Genes that are different versions of the same gene (Mojave, Lesser and Butter in ball pythons)
    # share a group: an animal carries at most two of them, one from each parent.
    allele_group = models.CharField(max_length=40, blank=True)
    notes = models.CharField(max_length=300, blank=True, help_text='Shown in the calculator, e.g. a known health issue')

    class Meta:
        ordering = ['species__name', 'name']
        constraints = [models.UniqueConstraint(fields=['species', 'name'], name='gene_unique_name_per_species')]

    def __str__(self):
        return f'{self.name} ({self.species.name})'

    @property
    def two_copy_name(self):
        if self.inheritance == self.Inheritance.INCOMPLETE_DOMINANT:
            return self.super_form or f'Super {self.name}'
        return self.name


class GeneAlias(models.Model):
    """Another name for a gene: a Chinese name, a spelling, a trade name (Piebald for Pied)."""
    gene = models.ForeignKey(Gene, on_delete=models.CASCADE, related_name='aliases')
    name = models.CharField(max_length=60)

    class Meta:
        verbose_name_plural = 'Gene aliases'
        constraints = [models.UniqueConstraint(fields=['gene', 'name'], name='gene_alias_unique')]

    def __str__(self):
        return self.name
