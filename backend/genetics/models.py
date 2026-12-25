"""
Structured genetics (issue #49): the genes (morphs) known for each species and how each is inherited.
Listings still type their genes as text ("Pastel/het Pied"); this catalog gives search the other
names of those genes, the editor its suggestions, and the pairing calculator its rules.
"""
from django.conf import settings
from django.db import models
from django.utils.translation import get_language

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
    # The names Taiwanese keepers use, shown on the Chinese site (and searchable). Blank where the
    # hobby has no settled Chinese name: the English one is shown instead.
    name_zh = models.CharField('Chinese name', max_length=60, blank=True)
    super_form_zh = models.CharField('Chinese two-copy name', max_length=80, blank=True)
    notes_zh = models.CharField('Chinese notes', max_length=300, blank=True)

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


def _chinese():
    return (get_language() or '').lower().startswith('zh')


def display_name(gene):
    """The gene's name in the active language (the English name where there is no Chinese one)."""
    return gene.name_zh if _chinese() and gene.name_zh else gene.name


def display_two_copy_name(gene):
    if gene.inheritance != Gene.Inheritance.INCOMPLETE_DOMINANT:
        return display_name(gene)
    if _chinese():
        if gene.super_form_zh:
            return gene.super_form_zh
        if not gene.super_form and gene.name_zh:
            return f'超級{gene.name_zh}'
    return gene.two_copy_name


def display_notes(gene):
    return gene.notes_zh if _chinese() and gene.notes_zh else gene.notes


class GeneAlias(models.Model):
    """Another name for a gene: a Chinese name, a spelling, a trade name (Piebald for Pied)."""
    gene = models.ForeignKey(Gene, on_delete=models.CASCADE, related_name='aliases')
    name = models.CharField(max_length=60)

    class Meta:
        verbose_name_plural = 'Gene aliases'
        constraints = [models.UniqueConstraint(fields=['gene', 'name'], name='gene_alias_unique')]

    def __str__(self):
        return self.name


class GeneNameSuggestion(models.Model):
    """
    A keeper's suggestion for a gene's Chinese name ("Pied is 派 on most Taiwanese sites"), sent from
    the site so staff can check the catalog's names against what the hobby really uses.
    """
    class Status(models.TextChoices):
        NEW = 'new', 'New'
        USED = 'used', 'Name used'
        DISMISSED = 'dismissed', 'Dismissed'

    gene = models.ForeignKey(Gene, on_delete=models.CASCADE, related_name='name_suggestions')
    account = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name='gene_name_suggestions')
    # The Chinese name shown when it was sent, so staff see what the keeper was correcting.
    shown_name = models.CharField(max_length=60, blank=True)
    suggested_name = models.CharField(max_length=60)
    note = models.CharField(max_length=300, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.NEW)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-created_at']
        constraints = [
            # One open suggestion per keeper and gene: sending again replaces it.
            models.UniqueConstraint(fields=['gene', 'account'], condition=models.Q(status='new'), name='gene_name_suggestion_one_open'),
        ]

    def __str__(self):
        return f'{self.gene.name}: {self.suggested_name}'
