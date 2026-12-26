from django.db import models
from django.utils import timezone
from account.models import Account

# Create your models here.
class BasePost(models.Model):
    class Locations(models.TextChoices):
        # --- 6 Special Municipalities (直轄市) ---
        TPE = 'TPE', '臺北市'
        NWT = 'NWT', '新北市'
        TYN = 'TYN', '桃園市'
        TXG = 'TXG', '臺中市'
        TNN = 'TNN', '臺南市 '
        KHH = 'KHH', '高雄市'
        # --- 3 Provincial Cities (市) ---
        KEE = 'KEE', '基隆市'
        HSZ = 'HSZ', '新竹市'
        CYI = 'CYI', '嘉義市'
        # --- 13 Counties (縣) ---
        HSQ = 'HSQ', '新竹縣'
        MIA = 'MIA', '苗栗縣'
        CHA = 'CHA', '彰化縣'
        NAN = 'NAN', '南投縣'
        YUN = 'YUN', '雲林縣'
        CYQ = 'CYQ', '嘉義縣'
        PIF = 'PIF', '屏東縣'
        ILA = 'ILA', '宜蘭縣'
        HUA = 'HUA', '花蓮縣'
        TTT = 'TTT', '臺東縣'
        PEN = 'PEN', '澎湖縣'
        KIN = 'KIN', '金門縣'
        LIE = 'LIE', '連江縣'
        OTH = 'OTH', '其他'
    
    # Sellers mark a listing reserved or sold instead of deleting it. Sold listings drop out of the
    # marketplace but keep their page; a completed auction sale marks the listing sold.
    class Status(models.TextChoices):
        AVAILABLE = 'available', 'Available'
        RESERVED = 'reserved', 'Reserved'
        SOLD = 'sold', 'Sold'
        # Not renewed in time (post/expiry.py): off the marketplace, like sold, until the seller renews it.
        EXPIRED = 'expired', 'Expired'

    account = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='%(class)s_posts')
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.AVAILABLE)
    # Hidden by moderation (a staff action, or enough reports): only the owner and staff can see it.
    is_hidden = models.BooleanField(default=False, help_text='Hidden from everyone but the owner and staff')
    title = models.CharField(max_length=200)
    # Optional so the quick, photo-first listing flow can post with just photos, species, price and place.
    description = models.TextField(blank=True)
    price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    location = models.CharField(max_length=5, choices=Locations.choices, default=Locations.OTH)
    contact_info = models.CharField(max_length=200)
    shipping_methods = models.JSONField(default=list, help_text="List of shipping methods: ['localPickup', 'shipping']")
    image = models.URLField(blank=True, help_text="Cover photo URL")
    gallery = models.JSONField(default=list, help_text="All photo URLs, cover first")
    # Set by the photos action (post/photos.py); empty when the cover wasn't uploaded here.
    thumbnail = models.URLField(max_length=300, blank=True, help_text="Card-sized copy of the cover photo")
    # Perceptual hash of each uploaded photo, by URL ({url: hex}), to catch the same photos posted again
    # (post/duplicates.py). Seeded and older photos have none.
    photo_hashes = models.JSONField(default=dict, blank=True)
    # The seller said this isn't a repost even though it looked like one of their listings; for staff.
    duplicate_confirmed = models.BooleanField(default=False)
    # Swaps: the seller would take a trade for it, and says what they'd like (shown on the listing, so
    # it's public text and may not carry contact details). Buyers then propose a swap as an offer.
    open_to_trades = models.BooleanField(default=False)
    trade_wants = models.CharField(max_length=300, blank=True)
    # Picked by staff for the home page's "Staff picks" row (staff page).
    is_staff_pick = models.BooleanField(default=False)
    # When the seller last confirmed it's still for sale (renewing it); null means since it was posted.
    renewed_at = models.DateTimeField(null=True, blank=True, editable=False)
    # When the seller was asked to renew it; it expires if they don't within the grace period.
    expiry_warned_at = models.DateTimeField(null=True, blank=True, editable=False)
    # Search tokens (post/search.py), rebuilt on every save: title, species names and genes in
    # `search_title`, the description in `search_body`. Postgres indexes them as one text vector.
    search_title = models.TextField(blank=True, default='', editable=False)
    search_body = models.TextField(blank=True, default='', editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    SEARCH_SOURCE_FIELDS = {'title', 'description', 'genetics', 'species', 'category'}

    class Meta:
        abstract = True

    def save(self, *args, **kwargs):
        from . import search
        self.search_title, self.search_body = search.listing_document(self)
        update_fields = kwargs.get('update_fields')
        if update_fields is not None and self.SEARCH_SOURCE_FIELDS & set(update_fields):
            kwargs['update_fields'] = {*update_fields, 'search_title', 'search_body'}
        # Putting an expired listing back on sale counts as renewing it.
        if self.pk and self.status != self.Status.EXPIRED:
            previous = type(self).objects.filter(pk=self.pk).values_list('status', flat=True).first()
            if previous == self.Status.EXPIRED:
                self.renewed_at, self.expiry_warned_at = timezone.now(), None
                if update_fields is not None:
                    kwargs['update_fields'] = {*kwargs['update_fields'], 'renewed_at', 'expiry_warned_at'}
        super().save(*args, **kwargs)

class Species(models.Model):
    """
    A species sellers can choose. `trade_rule` says whether it may be sold here at all (post/protected.py):
    protected and banned species are refused, and some may only be listed with a permit staff checked.
    """
    class TradeRule(models.TextChoices):
        ALLOWED = 'allowed', 'Can be listed'
        PERMIT = 'permit', 'Needs a permit number, checked by staff before the listing shows'
        PROHIBITED = 'prohibited', "Can't be listed"

    class CitesAppendix(models.TextChoices):
        NONE = '', 'Not listed'
        I = 'I', 'Appendix I'
        II = 'II', 'Appendix II'
        III = 'III', 'Appendix III'

    name = models.CharField(max_length=100)
    trade_rule = models.CharField(max_length=20, choices=TradeRule.choices, default=TradeRule.ALLOWED)
    # Why, in a few words with the law or list behind it, shown to sellers who pick the species.
    trade_rule_note = models.CharField(max_length=300, blank=True, help_text='The law or list behind the rule, shown to sellers, e.g. "野生動物保育法 第35條；陸域保育類 第I級"')
    # For information on the listing page: international trade needs CITES papers, so buyers may ask for them.
    cites_appendix = models.CharField(max_length=3, choices=CitesAppendix.choices, blank=True, default='')

    class Meta:
        ordering = ['name']

    def __str__(self):
        return self.name


class CareSheet(models.Model):
    """
    A species' care sheet (#51), in both languages, written or checked by a keeper staff trust and
    credited on the page. Staff write it in the admin; it shows once published. Listings of the
    species link to it.
    """
    species = models.OneToOneField(Species, on_delete=models.CASCADE, related_name='care_sheet')
    summary_en = models.TextField(blank=True)
    summary_zh = models.TextField(blank=True)
    temperature_en = models.CharField(max_length=200, blank=True, help_text='e.g. Warm side 31-33 °C, cool side 24-27 °C')
    temperature_zh = models.CharField(max_length=200, blank=True)
    humidity_en = models.CharField(max_length=200, blank=True)
    humidity_zh = models.CharField(max_length=200, blank=True)
    diet_en = models.TextField(blank=True)
    diet_zh = models.TextField(blank=True)
    enclosure_en = models.TextField(blank=True)
    enclosure_zh = models.TextField(blank=True)
    lifespan_en = models.CharField(max_length=100, blank=True)
    lifespan_zh = models.CharField(max_length=100, blank=True)
    adult_size_en = models.CharField(max_length=100, blank=True)
    adult_size_zh = models.CharField(max_length=100, blank=True)
    # Who wrote or checked it (a breeder's name or shop), shown as the credit line.
    written_by = models.CharField(max_length=120, blank=True)
    is_published = models.BooleanField(default=False)
    updated_at = models.DateTimeField(auto_now=True)

    TEXT_FIELDS = ('summary', 'temperature', 'humidity', 'diet', 'enclosure', 'lifespan', 'adult_size')

    def __str__(self):
        return f'Care sheet: {self.species}'


class SpeciesAlias(models.Model):
    """
    Another name sellers use for a species (a common name, a spelling, the Chinese name). Typing it in
    the listing editor picks the species directly, so the listing needs no review. Mapping a requested
    species to an existing one adds one of these (see post/species.py).
    """
    species = models.ForeignKey(Species, on_delete=models.CASCADE, related_name='aliases')
    name = models.CharField(max_length=100, unique=True)

    class Meta:
        verbose_name = 'Species alias'
        verbose_name_plural = 'Species aliases'

    def __str__(self):
        return self.name


class SpeciesRequest(models.Model):
    """
    A species a seller typed that isn't in the species list. Listings waiting on it stay off the
    marketplace until staff map it to an existing species or add it as a new one; that way every
    published listing has a real species for the filters and search to use. Listings that ask for the
    same name share one request, so staff review each name once.
    """
    class Status(models.TextChoices):
        PENDING = 'pending', 'Pending review'
        APPROVED = 'approved', 'Approved'
        REJECTED = 'rejected', 'Rejected'

    name = models.CharField(max_length=100, help_text='As the seller typed it')
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    species = models.ForeignKey(
        Species, on_delete=models.SET_NULL, null=True, blank=True, related_name='requests',
        help_text='The species it was approved as',
    )
    # Shown to the seller when the request is rejected.
    staff_note = models.TextField(blank=True)
    reviewed_by = models.ForeignKey(Account, on_delete=models.SET_NULL, null=True, blank=True, related_name='species_requests_reviewed')
    reviewed_at = models.DateTimeField(null=True, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = 'Species request'
        verbose_name_plural = 'Species requests'
        ordering = ['-created_at', '-id']

    def __str__(self):
        return self.name


class EquipmentPost(BasePost):
    class ConditionChoices(models.IntegerChoices):
        NOT_FUNCTIONAL = 0, 'Not Functional'
        USED = 1, 'Used'
        NEW = 2, 'New'

    class CategoryChoices(models.TextChoices):
        ENCLOSURE = 'enclosure', 'Enclosure'
        HEATING = 'heating', 'Heating'
        LIGHTING = 'lighting', 'Lighting / UVB'
        CLIMATE = 'climate', 'Thermostats & monitoring'
        SUBSTRATE_DECOR = 'substrateDecor', 'Substrate & decor'
        TRANSPORT = 'transport', 'Carriers & transport'
        # Live insects, frozen rodents and prepared diets: sold like equipment, and the one category
        # buyers can set up repeat orders for (feeders app).
        FEEDERS = 'feeders', 'Feeders (live & frozen food)'
        OTHER = 'other', 'Other'

    condition = models.IntegerField(choices=ConditionChoices.choices, default=ConditionChoices.USED)
    category = models.CharField(max_length=20, choices=CategoryChoices.choices, default=CategoryChoices.OTHER)
    
    class Meta:
        verbose_name = 'Equipment Post'
        verbose_name_plural = 'Equipment Posts'
        # The marketplace's usual query: published, not sold, newest first.
        indexes = [models.Index(fields=['is_hidden', 'status', '-created_at'], name='equipment_market_idx')]


class LiveAnimalPost(BasePost):
    class SexChoices(models.TextChoices):
        MALE = '1.0', 'Male (1.0)'
        FEMALE = '0.1', 'Female (0.1)'
        UNSEXED = 'unsexed', 'Unsexed'
    
    class LifeStageChoices(models.TextChoices):
        HATCHLING = 'hatchling', 'Hatchling'
        JUVENILE = 'juvenile', 'Juvenile'
        SUB_ADULT = 'subAdult', 'Sub-Adult'
        ADULT = 'adult', 'Adult'

    # Why an owner is rehoming the animal (shown on the listing so adopters know what to expect).
    class RehomingReason(models.TextChoices):
        MOVING = 'moving', 'Moving or travelling'
        TIME = 'time', 'No longer has the time'
        HEALTH = 'health', 'Allergies or health'
        COST = 'cost', 'Can no longer afford its care'
        HOUSEHOLD = 'household', 'Family or landlord'
        OTHER = 'other', 'Something else'
    
    # Exactly one of these is set: a listing whose species is still under review (or was rejected)
    # has no species yet and stays unpublished; approving the request moves it to `species`.
    species = models.ForeignKey(Species, on_delete=models.CASCADE, null=True, blank=True, related_name='live_posts')
    species_request = models.ForeignKey(
        SpeciesRequest, on_delete=models.PROTECT, null=True, blank=True, related_name='listings',
    )
    sex = models.CharField(max_length=20, choices=SexChoices.choices, default=SexChoices.UNSEXED)
    genetics = models.TextField(blank=True, help_text="Genetic traits separated by '/', e.g. 'Pastel/Pied'")
    life_stage = models.CharField(max_length=20, choices=LifeStageChoices.choices, default=LifeStageChoices.ADULT)
    age_years = models.FloatField(null=True, blank=True, help_text="Age in years")
    weight_grams = models.FloatField(null=True, blank=True, help_text="Weight in grams")
    size_cm = models.FloatField(null=True, blank=True, help_text="Size/Length in centimeters")
    diets = models.JSONField(default=list, help_text="List of diets: ['live', 'frozenThawed', 'pellets']")
    guide_notes = models.TextField(blank=True)
    # A free adoption rather than a sale (the rehoming section): an owner who can't keep the animal any
    # more gives it to a new home. Always free, so the price is 0 (a database rule) and it can't be
    # auctioned; the seller still picks who adopts it through the usual inquiries.
    is_rehoming = models.BooleanField(default=False)
    rehoming_reason = models.CharField(max_length=20, choices=RehomingReason.choices, blank=True)
    
    # A species that needs a permit (Species.TradeRule.PERMIT): the listing waits until staff check the
    # permit number its seller gave (post/protected.py).
    class PermitStatus(models.TextChoices):
        NOT_NEEDED = '', 'Not needed'
        NEEDED = 'needed', 'Waiting for the seller to add a permit number'
        PENDING = 'pending', 'Waiting for a staff check'
        APPROVED = 'approved', 'Checked'
        REJECTED = 'rejected', 'Turned down'

    permit_number = models.CharField(max_length=80, blank=True)
    permit_status = models.CharField(max_length=20, choices=PermitStatus.choices, blank=True, default='')
    # Shown to the seller when the permit is turned down.
    permit_note = models.CharField(max_length=500, blank=True)

    # Listings the public may see: not hidden by moderation, with a reviewed species, and with a checked
    # permit where the species needs one. The marketplace, search alerts and auctions all go by this.
    PUBLISHED = models.Q(
        is_hidden=False, species__isnull=False, account__is_active=True, permit_status__in=['', 'approved'],
    )

    class Meta:
        verbose_name = 'Live Animal Post'
        verbose_name_plural = 'Live Animal Posts'
        indexes = [
            models.Index(fields=['is_hidden', 'status', '-created_at'], name='animal_market_idx'),
            models.Index(fields=['species', 'status'], name='animal_species_status_idx'),
        ]
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(species__isnull=False, species_request__isnull=True)
                    | models.Q(species__isnull=True, species_request__isnull=False)
                ),
                name='live_animal_post_has_species_or_request',
            ),
            models.CheckConstraint(
                condition=models.Q(is_rehoming=False) | models.Q(price__isnull=True) | models.Q(price=0),
                name='rehoming_listing_is_free',
            ),
        ]


class ClutchAnimal(models.Model):
    """
    One animal of a clutch listing: a breeder lists a whole clutch (or a group of siblings) as one
    listing, and each animal has its own sex, morph, price and status. A listing with clutch animals
    takes its price (the lowest asking price still for sale) and status from them (post/clutch.py).
    """
    Status = BasePost.Status

    post = models.ForeignKey(LiveAnimalPost, on_delete=models.CASCADE, related_name='clutch_animals')
    position = models.PositiveSmallIntegerField(default=0)
    # The seller's own name for the animal, e.g. "A", "#3" or "Red tail".
    label = models.CharField(max_length=40, blank=True)
    sex = models.CharField(max_length=20, choices=LiveAnimalPost.SexChoices.choices, default=LiveAnimalPost.SexChoices.UNSEXED)
    genetics = models.CharField(max_length=300, blank=True, help_text="Genetic traits separated by '/', e.g. 'Pastel/Pied'")
    price = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    # Expired is the listing's state, never an animal's.
    status = models.CharField(
        max_length=20, default=BasePost.Status.AVAILABLE,
        choices=[choice for choice in BasePost.Status.choices if choice[0] != BasePost.Status.EXPIRED],
    )

    class Meta:
        verbose_name = 'Clutch animal'
        verbose_name_plural = 'Clutch animals'
        ordering = ['position', 'id']
        indexes = [models.Index(fields=['post', 'status'], name='clutch_animal_post_status_idx')]

    def __str__(self):
        return self.label or f'Animal {self.position + 1}'


class LineChatReveal(models.Model):
    """
    A buyer opened "Message seller on LINE" on a listing, so was given the seller's LINE link. Kept so a
    buyer can only collect a few sellers' LINE IDs a day (settings.LINE_CHAT_DAILY_SELLER_LIMIT): that's
    what stops an account harvesting them, on top of the per-hour throttle.
    """
    viewer = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='line_chats_opened')
    seller = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='line_chats_received')
    live_animal_post = models.ForeignKey('LiveAnimalPost', on_delete=models.CASCADE, null=True, blank=True, related_name='line_chats')
    equipment_post = models.ForeignKey('EquipmentPost', on_delete=models.CASCADE, null=True, blank=True, related_name='line_chats')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        indexes = [models.Index(fields=['viewer', 'created_at'])]

    @property
    def post(self):
        return self.live_animal_post or self.equipment_post


class ContactRequest(models.Model):
    """
    An inquiry: a buyer sent their contact details to a seller about a listing (once per buyer and
    listing). The seller reads it on their Inquiries page and marks it replied once they've reached out,
    which the buyer sees on theirs. Nothing is emailed.
    """
    requester = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='contact_requests_sent')
    live_animal_post = models.ForeignKey(LiveAnimalPost, on_delete=models.CASCADE, null=True, blank=True, related_name='contact_requests')
    equipment_post = models.ForeignKey(EquipmentPost, on_delete=models.CASCADE, null=True, blank=True, related_name='contact_requests')
    created_at = models.DateTimeField(auto_now_add=True)
    # When the seller said they'd got in touch; null while the buyer is still waiting.
    replied_at = models.DateTimeField(null=True, blank=True)
    # The buyer asked to see a feeding video. Videos aren't stored on the site (storage costs money);
    # the seller sends one over LINE or another app, using the details this inquiry gives them.
    wants_video = models.BooleanField(default=False)
    # A short note from the buyer ("Is she eating frozen-thawed?"). Only the seller reads it, and it
    # may not carry contact details: the buyer's details already travel with the inquiry.
    message = models.TextField(blank=True, max_length=500)

    class Meta:
        verbose_name = 'Contact Request'
        verbose_name_plural = 'Contact Requests'

    @property
    def post(self):
        return self.live_animal_post or self.equipment_post


class Report(models.Model):
    """Records a user flagging a listing, or an account, for manual moderation review."""
    class Status(models.TextChoices):
        PENDING = 'pending', 'Pending review'
        RESOLVED = 'resolved', 'Resolved (action taken)'
        DISMISSED = 'dismissed', 'Dismissed (nothing wrong)'

    class Reason(models.TextChoices):
        SCAM = 'scam', 'Scam or fraud'
        PROTECTED_SPECIES = 'protected_species', 'Protected or illegal animal'
        WELFARE = 'welfare', 'Animal welfare concern'
        WRONG_INFO = 'wrong_info', 'Wrong or misleading details'
        SPAM = 'spam', 'Spam or repeated listing'
        ABUSE = 'abuse', 'Harassment or abuse'
        OTHER = 'other', 'Something else'

    reporter = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='reports_filed')
    # What is reported: exactly one of a listing (the pair of FKs), an account or a wanted ad.
    live_animal_post = models.ForeignKey(LiveAnimalPost, on_delete=models.CASCADE, null=True, blank=True, related_name='reports')
    equipment_post = models.ForeignKey(EquipmentPost, on_delete=models.CASCADE, null=True, blank=True, related_name='reports')
    reported_account = models.ForeignKey(Account, on_delete=models.CASCADE, null=True, blank=True, related_name='reports_received')
    # ...or a wanted ad (a string reference: the wanted app imports this one).
    wanted_ad = models.ForeignKey('wanted.WantedAd', on_delete=models.CASCADE, null=True, blank=True, related_name='reports')
    reason = models.CharField(max_length=30, choices=Reason.choices, default=Reason.OTHER)
    details = models.TextField(blank=True, max_length=1000)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.PENDING)
    reviewed_by = models.ForeignKey(Account, on_delete=models.SET_NULL, null=True, blank=True, related_name='reports_reviewed')
    reviewed_at = models.DateTimeField(null=True, blank=True)
    staff_note = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = 'Report'
        verbose_name_plural = 'Reports'

    @property
    def post(self):
        return self.live_animal_post or self.equipment_post

class Favorite(models.Model):
    """A listing a user saved to come back to; they're emailed if its price drops."""
    account = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='favorites')
    live_animal_post = models.ForeignKey(LiveAnimalPost, on_delete=models.CASCADE, null=True, blank=True, related_name='favorites')
    equipment_post = models.ForeignKey(EquipmentPost, on_delete=models.CASCADE, null=True, blank=True, related_name='favorites')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = 'Favorite'
        verbose_name_plural = 'Favorites'
        ordering = ['-created_at', '-id']
        constraints = [
            models.CheckConstraint(
                condition=(
                    models.Q(live_animal_post__isnull=False, equipment_post__isnull=True)
                    | models.Q(live_animal_post__isnull=True, equipment_post__isnull=False)
                ),
                name='favorite_has_exactly_one_listing',
            ),
            models.UniqueConstraint(fields=['account', 'live_animal_post'], name='one_favorite_per_live_animal_post'),
            models.UniqueConstraint(fields=['account', 'equipment_post'], name='one_favorite_per_equipment_post'),
        ]

    @property
    def post(self):
        return self.live_animal_post or self.equipment_post


class SavedSearch(models.Model):
    """
    A marketplace search a user asked to be told about. `listing_type` is the half of the marketplace it
    searches, and `query` is that listing API's query string (the sidebar filters and search, e.g.
    "search=pied&sex=1.0"); `manage.py send_search_alerts` alerts them to new matches since
    `last_alerted_at`.
    """
    class ListingType(models.TextChoices):
        LIVE_ANIMAL = 'live_animal', 'Live animal'
        EQUIPMENT = 'equipment', 'Equipment'

    account = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='saved_searches')
    listing_type = models.CharField(max_length=20, choices=ListingType.choices, default=ListingType.LIVE_ANIMAL)
    name = models.CharField(max_length=100)
    query = models.CharField(max_length=1000)
    last_alerted_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = 'Saved search'
        verbose_name_plural = 'Saved searches'
        ordering = ['-created_at', '-id']

    def __str__(self):
        return f'{self.account}: {self.name}'
