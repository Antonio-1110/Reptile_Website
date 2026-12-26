"""
Deals between a buyer and a seller, from first price to after the hand-over, with the site never
holding the money (fixed-price sales are paid directly between the two):

- Offer: the buyer proposes a price (or a swap); the seller accepts, declines or counters, and so on
  until one side accepts. Accepting starts a Deal.
- Deal: the animal (or item) is reserved for the buyer for a set time. The two plan where and when to
  meet, both tick the hand-over checklist, and once both have confirmed the sale is complete and the
  listing is sold. Afterwards the buyer keeps the seller's care notes and the two can keep messaging.
- ListingQuestion: a public question on a listing, answered by the seller for everyone.
- BuyerReview: a seller's rating of a buyer they dealt with, so no-shows are visible.

Contact details: the two sides of a reserved or completed deal see each other's details on the deal
(Account.contact_details()); nothing here is public except answered questions and buyer reviews, and
free text that is public or reaches the other side before a deal exists is refused if it carries
contact details (common/contact_text.py), so offers and questions can't be used to harvest them.
"""
from django.core.validators import MaxValueValidator, MinValueValidator
from django.db import models
from django.db.models import Q

from account.models import Account
from post.models import ClutchAnimal, EquipmentPost, LiveAnimalPost


class ListingLink(models.Model):
    """The listing (one of the two kinds) and, for a clutch listing, which of its animals."""
    live_animal_post = models.ForeignKey(LiveAnimalPost, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    equipment_post = models.ForeignKey(EquipmentPost, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    clutch_animal = models.ForeignKey(ClutchAnimal, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    # Kept so the record still reads sensibly if the listing is deleted later.
    title = models.CharField(max_length=250)
    is_equipment = models.BooleanField(default=False)

    class Meta:
        abstract = True

    @property
    def post(self):
        return self.live_animal_post or self.equipment_post


class Offer(ListingLink):
    class Kind(models.TextChoices):
        PRICE = 'price', 'Price'
        # The buyer offers an animal or item of their own, plus `amount` in cash if any.
        SWAP = 'swap', 'Swap'

    class Status(models.TextChoices):
        PENDING = 'pending', 'Waiting for an answer'
        ACCEPTED = 'accepted', 'Accepted'
        DECLINED = 'declined', 'Declined'
        WITHDRAWN = 'withdrawn', 'Withdrawn'
        EXPIRED = 'expired', 'Expired'

    class Side(models.TextChoices):
        BUYER = 'buyer', 'Buyer'
        SELLER = 'seller', 'Seller'

    buyer = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='offers_made')
    # Expo pickup: the buyer will collect it at this expo (one the seller said they're bringing it to).
    # Accepting the offer books the hand-over there.
    pickup_expo = models.ForeignKey('staff.Expo', on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    seller = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='offers_received')
    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.PRICE)
    # The price on the table now (the last offer or counter-offer). A swap may have none.
    amount = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    swap_description = models.CharField(max_length=500, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.PENDING)
    # Who made the last move: the other side is the one to answer.
    last_by = models.CharField(max_length=10, choices=Side.choices, default=Side.BUYER)
    # Every move, oldest first: [{"by": "buyer", "amount": "1200.00", "message": "...", "at": "..."}].
    history = models.JSONField(default=list)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-updated_at', '-id']
        indexes = [
            models.Index(fields=['buyer', 'status'], name='offer_buyer_status_idx'),
            models.Index(fields=['seller', 'status'], name='offer_seller_status_idx'),
            models.Index(fields=['status', 'expires_at'], name='offer_status_expiry_idx'),
        ]
        constraints = [
            models.CheckConstraint(condition=Q(amount__isnull=True) | Q(amount__gte=0), name='offer_amount_not_negative'),
            models.CheckConstraint(condition=Q(kind='swap') | Q(amount__isnull=False), name='price_offer_has_amount'),
            models.CheckConstraint(condition=~Q(buyer=models.F('seller')), name='no_offer_on_own_listing'),
        ]

    def __str__(self):
        return f'{self.buyer} → {self.title}: {self.amount}'

    def turn(self):
        """Who has to answer next."""
        return self.Side.SELLER if self.last_by == self.Side.BUYER else self.Side.BUYER


class Deal(ListingLink):
    class Status(models.TextChoices):
        RESERVED = 'reserved', 'Reserved for the buyer'
        COMPLETED = 'completed', 'Handed over'
        CANCELLED = 'cancelled', 'Cancelled'
        # The reservation ran out before the hand-over.
        EXPIRED = 'expired', 'Reservation ran out'

    class CancelReason(models.TextChoices):
        NO_SHOW = 'no_show', "The other side didn't show up"
        CHANGED_MIND = 'changed_mind', 'Changed my mind'
        PROBLEM = 'problem', 'Something was wrong with the animal or item'
        OTHER = 'other', 'Something else'

    buyer = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='deals_as_buyer')
    seller = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='deals_as_seller')
    offer = models.OneToOneField(Offer, on_delete=models.SET_NULL, null=True, blank=True, related_name='deal')
    price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    swap_description = models.CharField(max_length=500, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.RESERVED)
    reserved_until = models.DateTimeField()
    # A seller may extend a reservation once (DEAL_RESERVATION_DAYS more).
    extended = models.BooleanField(default=False)
    cancelled_by = models.ForeignKey(Account, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    cancel_reason = models.CharField(max_length=20, choices=CancelReason.choices, blank=True)
    cancel_note = models.CharField(max_length=300, blank=True)

    # Meet-up planner: one side proposes, the other confirms. Changing it clears the confirmation.
    meetup_place = models.CharField(max_length=200, blank=True)
    meetup_at = models.DateTimeField(null=True, blank=True)
    meetup_expo = models.ForeignKey('staff.Expo', on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    meetup_proposed_by = models.ForeignKey(Account, on_delete=models.SET_NULL, null=True, blank=True, related_name='+')
    meetup_confirmed_at = models.DateTimeField(null=True, blank=True)

    # Hand-over checklist (deals/checklist.py): the items each side ticked, a note, and when they
    # confirmed. Both confirmed = handed over.
    seller_checks = models.JSONField(default=list)
    buyer_checks = models.JSONField(default=list)
    seller_note = models.CharField(max_length=500, blank=True)
    buyer_note = models.CharField(max_length=500, blank=True)
    seller_confirmed_at = models.DateTimeField(null=True, blank=True)
    buyer_confirmed_at = models.DateTimeField(null=True, blank=True)
    # The seller's health guarantee, fixed once the buyer has confirmed the hand-over.
    health_guarantee_days = models.PositiveSmallIntegerField(default=0, validators=[MaxValueValidator(90)])
    guarantee_terms = models.CharField(max_length=500, blank=True)

    # New owner support: the seller's care notes (started from the listing's care notes).
    care_notes = models.TextField(blank=True, max_length=3000)

    created_at = models.DateTimeField(auto_now_add=True)
    completed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ['-created_at', '-id']
        indexes = [
            models.Index(fields=['status', 'reserved_until'], name='deal_status_reserved_idx'),
        ]
        constraints = [
            # One live reservation per animal or item; deals/services.py also locks the listing row.
            models.UniqueConstraint(
                fields=['live_animal_post'], condition=Q(status='reserved', clutch_animal__isnull=True, live_animal_post__isnull=False),
                name='one_reservation_per_live_animal_post',
            ),
            models.UniqueConstraint(
                fields=['clutch_animal'], condition=Q(status='reserved', clutch_animal__isnull=False),
                name='one_reservation_per_clutch_animal',
            ),
            models.UniqueConstraint(
                fields=['equipment_post'], condition=Q(status='reserved', equipment_post__isnull=False),
                name='one_reservation_per_equipment_post',
            ),
            models.CheckConstraint(condition=~Q(buyer=models.F('seller')), name='no_deal_with_yourself'),
            models.CheckConstraint(condition=Q(price__isnull=True) | Q(price__gte=0), name='deal_price_not_negative'),
        ]

    def __str__(self):
        return f'{self.title}: {self.seller} → {self.buyer} ({self.status})'

    def side_of(self, account):
        if account.pk == self.buyer_id:
            return Offer.Side.BUYER
        if account.pk == self.seller_id:
            return Offer.Side.SELLER
        return None

    def other_party(self, account):
        return self.seller if account.pk == self.buyer_id else self.buyer


class DealMessage(models.Model):
    """A message between the two sides of a deal; after the hand-over, the new owner's updates."""
    deal = models.ForeignKey(Deal, on_delete=models.CASCADE, related_name='messages')
    author = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='+')
    text = models.TextField(max_length=1000)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']


class ListingQuestion(models.Model):
    """A question asked in public on a listing. Only answered ones are shown to everyone."""
    live_animal_post = models.ForeignKey(LiveAnimalPost, on_delete=models.CASCADE, null=True, blank=True, related_name='questions')
    equipment_post = models.ForeignKey(EquipmentPost, on_delete=models.CASCADE, null=True, blank=True, related_name='questions')
    asker = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='listing_questions')
    question = models.CharField(max_length=500)
    answer = models.TextField(blank=True, max_length=1000)
    answered_at = models.DateTimeField(null=True, blank=True)
    # The seller can hide a question rather than answer it (off-topic, rude, already answered).
    is_hidden = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['created_at', 'id']
        indexes = [models.Index(fields=['asker', 'created_at'], name='question_asker_created_idx')]
        constraints = [
            models.CheckConstraint(
                condition=Q(live_animal_post__isnull=False, equipment_post__isnull=True)
                | Q(live_animal_post__isnull=True, equipment_post__isnull=False),
                name='question_on_one_listing',
            ),
        ]

    @property
    def post(self):
        return self.live_animal_post or self.equipment_post


class BuyerReview(models.Model):
    """
    A seller's rating of a buyer they had a deal (or an auction order) with. One per seller and buyer,
    editable. `no_show` marks a buyer who reserved and then never came; the public summary counts them.
    """
    buyer = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='buyer_reviews_received')
    seller = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='buyer_reviews_written')
    rating = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    comment = models.TextField(blank=True, max_length=1000)
    no_show = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.UniqueConstraint(fields=['buyer', 'seller'], name='one_buyer_review_per_seller'),
            models.CheckConstraint(condition=Q(rating__gte=1, rating__lte=5), name='buyer_review_rating_1_to_5'),
            models.CheckConstraint(condition=~Q(buyer=models.F('seller')), name='no_reviewing_yourself_as_buyer'),
        ]


class ExpoPickup(models.Model):
    """
    A seller bringing a listing to an expo: buyers see it on the listing and the expo's page, and can
    reserve it online to collect there (an offer with `pickup_expo`), so they don't arrive to find it
    sold and the seller doesn't haul animals nobody asked for.
    """
    expo = models.ForeignKey('staff.Expo', on_delete=models.CASCADE, related_name='pickups')
    seller = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='expo_pickups')
    live_animal_post = models.ForeignKey(LiveAnimalPost, on_delete=models.CASCADE, null=True, blank=True, related_name='expo_pickups')
    equipment_post = models.ForeignKey(EquipmentPost, on_delete=models.CASCADE, null=True, blank=True, related_name='expo_pickups')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ['expo__starts_on', 'id']
        constraints = [
            models.CheckConstraint(condition=Q(live_animal_post__isnull=True) ^ Q(equipment_post__isnull=True), name='expo_pickup_one_listing'),
            models.UniqueConstraint(fields=['expo', 'live_animal_post'], condition=Q(live_animal_post__isnull=False), name='expo_pickup_live_once'),
            models.UniqueConstraint(fields=['expo', 'equipment_post'], condition=Q(equipment_post__isnull=False), name='expo_pickup_equipment_once'),
        ]

    @property
    def post(self):
        return self.live_animal_post or self.equipment_post
