from urllib.parse import quote

from django.conf import settings
from django.db import models
from django.db.models import Q
from django.db.models.functions import Lower
from django.utils import timezone
from django.contrib.auth.models import AbstractUser
from django.core.validators import MinValueValidator, MaxValueValidator


class Account(AbstractUser):
    class AccountType(models.TextChoices):
        HOBBYIST = 'hobbyist', 'Hobbyist'
        COMMERCIAL = 'commercial', 'Commercial'

    # Note: username, email, password inherited from AbstractUser
    account_type = models.CharField(
        max_length=20,
        choices=AccountType.choices,
        default=AccountType.HOBBYIST,
    )
    phone_number = models.CharField(max_length=15, blank=True, null=True)
    personal_id = models.CharField(max_length=12, blank=True, null=True)
    line_id = models.CharField(max_length=40, blank=True, null=True)
    # The seller lets signed-in, verified buyers open a LINE chat with them from a listing ("Message
    # seller on LINE"). Off by default: a LINE ID is a contact detail (AGENTS.md §3), so it's handed out
    # only with the seller's consent, one buyer at a time, rate-limited (post.views.LineChatMixin).
    line_chat_enabled = models.BooleanField(default=False)
    # Opted in to the weekly "new this week" email (post/weekly.py). Off by default: nobody is mailed
    # something they didn't ask for.
    weekly_digest = models.BooleanField(default=False)
    weekly_digest_sent_at = models.DateTimeField(null=True, blank=True)
    # Contact details buyers may use; separate from the login `email`, which stays private.
    contact_email = models.EmailField(blank=True)
    instagram = models.CharField(max_length=60, blank=True, help_text="Instagram handle, e.g. @geckogarden")
    facebook = models.CharField(max_length=200, blank=True, help_text="Facebook page name or URL")

    # Seller profile
    seller_rating = models.FloatField(
        default=0.0,
        validators=[MinValueValidator(0.0), MaxValueValidator(5.0)],
        help_text="Average seller rating (0-5)",
        blank=True,
        null=True,
    )
    total_reviews = models.IntegerField(default=0)
    bio = models.TextField(blank=True, null=True, max_length=500)
    verified_seller = models.BooleanField(default=False)
    # Whether the owner has opened the link emailed to `email`. Only self-registration (and changing the
    # address) sets it to False; accounts made by staff, the seed data and existing accounts count as
    # verified. Unverified accounts can't post, contact sellers or bid (authentication.permissions).
    email_verified = models.BooleanField(default=True)
    # The Google account ("sub" claim) linked by signing in with Google (authentication/google.py).
    google_id = models.CharField(max_length=255, unique=True, null=True, blank=True, editable=False)
    # The LINE account ("sub" claim, a user ID LINE issues per provider) linked by LINE Login
    # (authentication/line.py). Not the `line_id` buyers type to find someone: it is never shown to anyone.
    line_user_id = models.CharField(max_length=64, unique=True, null=True, blank=True, editable=False)
    # When `phone_number` was confirmed by a text-message code (account/phone.py); cleared when the number
    # changes. A number can be verified on one account at a time (constraint below).
    phone_verified_at = models.DateTimeField(null=True, blank=True, editable=False)
    is_paid_account = models.BooleanField(default=False)
    # Staff suspension (staff page): the account can't sign in (is_active is turned off with it) and its
    # listings drop out of the marketplace. The reason is shown to staff, never to the public.
    suspended_at = models.DateTimeField(null=True, blank=True, editable=False)
    suspension_reason = models.CharField(max_length=500, blank=True, editable=False)
    # Invite links (/register?ref=<code>): who brought whom, for staff to see what grows the site.
    # No reward is attached yet. The code is made the first time the user opens their invite link.
    referral_code = models.CharField(max_length=12, unique=True, null=True, blank=True, editable=False)
    referred_by = models.ForeignKey('self', on_delete=models.SET_NULL, null=True, blank=True, editable=False, related_name='referrals')
    # Away mode (seller tools): while a seller is away (a holiday, an expo) their listings stay up but say
    # so, and buyers can't send inquiries. `away_until` is the last day away; it ends by itself after it.
    away_since = models.DateTimeField(null=True, blank=True, editable=False)
    away_until = models.DateField(null=True, blank=True)
    away_message = models.CharField(max_length=200, blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = 'Account'
        verbose_name_plural = 'Accounts'
        constraints = [
            # People can sign in with their email address, so it must pick out one account. Accounts
            # made without one (e.g. by createsuperuser) are left out.
            models.UniqueConstraint(Lower('email'), condition=~Q(email=''), name='account_email_unique_ci'),
            # A verified phone belongs to one account, so strikes for unpaid wins follow the person.
            models.UniqueConstraint(
                fields=['phone_number'], condition=Q(phone_verified_at__isnull=False), name='account_verified_phone_unique',
            ),
        ]

    def __str__(self):
        return self.username

    def ensure_referral_code(self):
        if not self.referral_code:
            import secrets
            alphabet = 'abcdefghjkmnpqrstuvwxyz23456789'  # no look-alike characters
            while True:
                code = ''.join(secrets.choice(alphabet) for _ in range(8))
                if not Account.objects.filter(referral_code=code).exists():
                    break
            Account.objects.filter(pk=self.pk, referral_code__isnull=True).update(referral_code=code)
            self.refresh_from_db(fields=['referral_code'])
        return self.referral_code

    @property
    def is_commercial(self):
        return self.account_type == self.AccountType.COMMERCIAL

    @property
    def requires_rating(self):
        return self.is_commercial

    @property
    def plan(self):
        """'hobbyist', 'commercial' or 'pro': which plan's limits (settings.PLAN_*) apply."""
        if not self.is_commercial:
            return 'hobbyist'
        return 'pro' if self.is_paid_account else 'commercial'

    @property
    def max_post_count(self):
        return getattr(settings, f'PLAN_{self.plan.upper()}_MAX_LISTINGS')

    @property
    def max_images_per_post(self):
        return getattr(settings, f'PLAN_{self.plan.upper()}_MAX_PHOTOS')

    @property
    def max_clutch_animals(self):
        # The same on every plan: a clutch is one listing, so it already counts against the listing cap.
        return settings.CLUTCH_MAX_ANIMALS

    @property
    def can_start_auction(self):
        # Starting an auction needs a commercial plan (Commercial or Commercial Pro, which differ in
        # the auction fee: auction.services.plan_fee_rate); anyone may bid (after paying a deposit).
        return self.is_commercial

    @property
    def line_chat_url(self):
        """LINE's add-friend link for this account's LINE ID if they accept LINE messages, else ''."""
        line_id = (self.line_id or '').strip()
        if not (self.line_chat_enabled and line_id):
            return ''
        # Official accounts are "@name"; personal LINE IDs are opened with a "~" prefix.
        handle = line_id if line_id.startswith('@') else f'~{line_id}'
        return f'https://line.me/R/ti/p/{quote(handle, safe="@~")}'

    @property
    def is_away(self):
        """Whether away mode is on today (it ends by itself once `away_until` has passed)."""
        if self.away_since is None:
            return False
        return self.away_until is None or self.away_until >= timezone.localdate()

    @property
    def line_linked(self):
        return bool(self.line_user_id)

    @property
    def phone_verified(self):
        return bool(self.phone_verified_at and self.phone_number)

    def can_create_post(self, current_post_count=0):
        return current_post_count < self.max_post_count

    def can_upload_images(self, image_count):
        return image_count <= self.max_images_per_post

    def get_display_name(self):
        """Return seller display name (first name + last name, or username)"""
        if self.first_name and self.last_name:
            return f"{self.first_name} {self.last_name}"
        elif self.first_name:
            return self.first_name
        return self.username
    def contact_details(self):
        """
        The ways to reach this person, as shared with the other side of a deal (a seller receiving a
        buyer's inquiry, or the two sides of a paid sale). Never exposed publicly. Empty fields are left out.
        """
        details = {
            # The username always identifies them on the site; a name only when they set one in
            # their profile, since get_display_name() falls back to the username.
            'username': self.username,
            'name': self.get_display_name() if self.first_name else '',
            'email': self.contact_email or self.email,
            'phone': self.phone_number,
            'line': self.line_id,
            'instagram': self.instagram,
            'facebook': self.facebook,
        }
        return {key: value for key, value in details.items() if value}


class Review(models.Model):
    """
    A buyer's rating of a seller. One per buyer and seller (the buyer can edit it). Only someone who
    contacted the seller about a listing, or bought from them at auction, may leave one; the seller's
    seller_rating and total_reviews are recomputed from these (see account/reviews.py).
    """
    seller = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='reviews_received')
    reviewer = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='reviews_written')
    rating = models.PositiveSmallIntegerField(validators=[MinValueValidator(1), MaxValueValidator(5)])
    comment = models.TextField(blank=True, max_length=1000)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ['-created_at', '-id']
        constraints = [
            models.UniqueConstraint(fields=['seller', 'reviewer'], name='one_review_per_buyer_per_seller'),
            models.CheckConstraint(condition=models.Q(rating__gte=1, rating__lte=5), name='review_rating_1_to_5'),
            models.CheckConstraint(condition=~models.Q(seller=models.F('reviewer')), name='no_reviewing_yourself'),
        ]

    def __str__(self):
        return f'{self.reviewer} → {self.seller}: {self.rating}★'


class UsernameChange(models.Model):
    """
    A username an account gave up, kept so staff can see who someone used to be (e.g. when a buyer
    reports a seller by an old name) and so the name isn't handed to someone else straight away
    (account/usernames.py). Changes on the day an account was made aren't recorded.
    """
    account = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='username_changes')
    old_username = models.CharField(max_length=150)
    new_username = models.CharField(max_length=150)
    changed_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ['-changed_at', '-id']

    def __str__(self):
        return f'{self.old_username} → {self.new_username}'


class PhoneVerification(models.Model):
    """A text-message code waiting to be entered (account/phone.py). Only the latest one per account counts."""
    account = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='phone_verifications')
    phone = models.CharField(max_length=15)
    code_hash = models.CharField(max_length=64)
    attempts = models.PositiveSmallIntegerField(default=0)
    expires_at = models.DateTimeField()
    created_at = models.DateTimeField(auto_now_add=True)

    def __str__(self):
        return f'{self.account} · {self.phone}'


class Block(models.Model):
    """
    One account blocking another: the blocked account can't send inquiries, open a LINE chat or review
    the blocker, and the blocker no longer sees the blocked account's listings in the marketplace.
    The blocked account isn't told.
    """
    blocker = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='blocks_made')
    blocked = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='blocks_received')
    created_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['blocker', 'blocked'], name='block_unique_pair'),
            models.CheckConstraint(condition=~Q(blocker=models.F('blocked')), name='block_not_self'),
        ]

    @staticmethod
    def exists_between(blocker_id, blocked_id):
        return Block.objects.filter(blocker_id=blocker_id, blocked_id=blocked_id).exists()


class Follow(models.Model):
    """
    A buyer following a seller: they get an alert when the seller lists something new (at most one
    alert per FOLLOW_ALERT_HOURS, so a seller posting twenty listings doesn't send twenty alerts).
    """
    follower = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='follows_made')
    seller = models.ForeignKey(Account, on_delete=models.CASCADE, related_name='followers')
    created_at = models.DateTimeField(auto_now_add=True)
    alerted_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=['follower', 'seller'], name='follow_unique_pair'),
            models.CheckConstraint(condition=~Q(follower=models.F('seller')), name='follow_not_self'),
        ]
