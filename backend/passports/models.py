"""
Animal passports: one page per animal with its parents, hatch date and feeding, shedding and weight
log, reached from a QR code (on the deli cup, the expo label or the listing). The breeder starts it,
and it passes to the buyer after the sale with its history intact, so the breeder's name and records
travel with every animal they hatch.

Built for breeders first: a whole clutch is made in one go, one feeding is logged for many animals at
once, and the list doubles as their own "who ate when" tracker, which is why they keep it up to date.
"""
import secrets

from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models

from account.models import Account
from post.models import LiveAnimalPost, Species

# No 0/O, 1/I/L: codes get read off printed labels and typed in by hand.
CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ'
CODE_LENGTH = 8


def new_code():
    return ''.join(secrets.choice(CODE_ALPHABET) for _ in range(CODE_LENGTH))


class Passport(models.Model):
    class Sex(models.TextChoices):
        MALE = '1.0', 'Male (1.0)'
        FEMALE = '0.1', 'Female (0.1)'
        UNSEXED = 'unsexed', 'Unsexed'

    # The public id in the QR code and URL. Random, so passports can't be listed by counting.
    code = models.CharField(max_length=12, unique=True, default=new_code, editable=False)
    # The current keeper: the only one who may edit it or add to its log.
    owner = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='passports')
    # Who hatched it, when that's someone on the site. Never changes after a sale: it's the breeder's
    # credit, and what makes a passport worth a breeder's time.
    bred_by = models.ForeignKey(Account, on_delete=models.SET_NULL, null=True, blank=True, related_name='bred_passports')
    # The breeder's own tag ("BP-26-014") or a pet name.
    name = models.CharField(max_length=60, blank=True)
    species = models.ForeignKey(Species, on_delete=models.SET_NULL, null=True, blank=True, related_name='passports')
    sex = models.CharField(max_length=10, choices=Sex.choices, default=Sex.UNSEXED)
    genetics = models.CharField(max_length=300, blank=True, help_text="Genes separated by '/', e.g. 'Pastel/het Pied'")
    hatch_date = models.DateField(null=True, blank=True)
    # Parents: another passport when the parent has one (the breeder's own adults), otherwise a line
    # of text ("Pastel het Pied, imported").
    sire = models.ForeignKey('self', on_delete=models.SET_NULL, null=True, blank=True, related_name='offspring_as_sire')
    dam = models.ForeignKey('self', on_delete=models.SET_NULL, null=True, blank=True, related_name='offspring_as_dam')
    sire_note = models.CharField(max_length=120, blank=True)
    dam_note = models.CharField(max_length=120, blank=True)
    # Where it came from when it wasn't bred by its keeper ("Imported from Germany, 2025").
    origin_note = models.CharField(max_length=200, blank=True)
    # Care notes for the next keeper: what it eats, how often, temperatures.
    care_notes = models.TextField(blank=True, max_length=2000)
    photo = models.URLField(max_length=500, blank=True)
    # The listing it's (or was) for sale in; the listing page links here.
    live_animal_post = models.ForeignKey(
        LiveAnimalPost, on_delete=models.SET_NULL, null=True, blank=True, related_name='passports',
    )
    # Which animal of that listing it is, when the listing is a clutch: the clutch table links each
    # animal to its own passport. Always one of `live_animal_post`'s animals.
    clutch_animal = models.ForeignKey(
        'post.ClutchAnimal', on_delete=models.SET_NULL, null=True, blank=True, related_name='passports',
    )
    # Off: only the keeper can open the page (a breeder's holdbacks, say).
    is_public = models.BooleanField(default=True)
    # Care reminders: the keeper's own rhythm for this animal. Blank = no reminder. The site counts
    # from the last logged meal or weighing, so a breeder who logs as they go is reminded only when
    # an animal is really due.
    feed_every_days = models.PositiveSmallIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(60)],
    )
    weigh_every_days = models.PositiveSmallIntegerField(
        null=True, blank=True, validators=[MinValueValidator(1), MaxValueValidator(180)],
    )
    # The day the keeper was last reminded about this animal, so one due date gives one reminder.
    reminded_on = models.DateField(null=True, blank=True, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']

    def __str__(self):
        return self.name or self.code


class PassportEntry(models.Model):
    """One line of the animal's log: a meal, a refused meal, a shed, a weight or a note."""
    class Kind(models.TextChoices):
        FED = 'fed', 'Fed'
        REFUSED = 'refused', 'Refused food'
        SHED = 'shed', 'Shed'
        WEIGHT = 'weight', 'Weighed'
        NOTE = 'note', 'Note'

    passport = models.ForeignKey(Passport, on_delete=models.CASCADE, related_name='entries')
    kind = models.CharField(max_length=10, choices=Kind.choices)
    date = models.DateField()
    food = models.CharField(max_length=80, blank=True, help_text='e.g. Frozen hopper mouse')
    weight_grams = models.DecimalField(max_digits=8, decimal_places=1, null=True, blank=True)
    note = models.CharField(max_length=300, blank=True)
    # Who wrote it: the page tells the breeder's records from later keepers' ones.
    recorded_by = models.ForeignKey(Account, on_delete=models.SET_NULL, null=True, related_name='+')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['-date', '-id']
        verbose_name_plural = 'Passport entries'
        indexes = [models.Index(fields=['passport', 'kind', '-date'], name='passport_entry_kind_date')]


def new_transfer_token():
    return secrets.token_urlsafe(18)


class PassportTransfer(models.Model):
    """
    Handing a passport to its new keeper. The seller makes a one-off link (or QR) and gives it to the
    buyer, who claims it while signed in; an auction sale that completes on the site hands it over by
    itself. Claimed rows stay as the passport's keeper history.
    """
    passport = models.ForeignKey(Passport, on_delete=models.CASCADE, related_name='transfers')
    from_account = models.ForeignKey(Account, on_delete=models.SET_NULL, null=True, related_name='+')
    to_account = models.ForeignKey(Account, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    token = models.CharField(max_length=40, unique=True, default=new_transfer_token, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    claimed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['created_at', 'id']
        constraints = [
            models.UniqueConstraint(
                fields=['passport'], condition=models.Q(claimed_at__isnull=True), name='one_open_transfer_per_passport',
            ),
        ]
