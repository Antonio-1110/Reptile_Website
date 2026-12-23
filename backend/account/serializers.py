import re
from django.conf import settings
from django.utils import formats, timezone
from django.utils.translation import gettext as _
from rest_framework import serializers
from common.contact_text import NoContactTextMixin, reject_contact_details
from . import reviews, usernames
from .models import Account, Review

class AccountSerializer(serializers.ModelSerializer):
    """An account and its plan limits; the base of the signed-in user's own profile (ProfileAccountSerializer)."""
    display_name = serializers.CharField(source='get_display_name', read_only=True)
    is_commercial = serializers.BooleanField(read_only=True)
    requires_rating = serializers.BooleanField(read_only=True)
    max_images_per_post = serializers.IntegerField(read_only=True)
    max_post_count = serializers.IntegerField(read_only=True)
    max_clutch_animals = serializers.IntegerField(read_only=True)
    can_start_auction = serializers.BooleanField(read_only=True)

    class Meta:
        model = Account
        fields = [
            'id',
            'username',
            'display_name',
            'email',
            'account_type',
            'is_commercial',
            'requires_rating',
            'seller_rating',
            'total_reviews',
            'verified_seller',
            'email_verified',
            'is_paid_account',
            'max_images_per_post',
            'max_post_count',
            'max_clutch_animals',
            'can_start_auction',
            'bio',
        ]
        # account_type is read-only: commercial is a paid upgrade, so it can't be self-assigned here.
        read_only_fields = [
            'id',
            'display_name',
            'account_type',
            'is_commercial',
            'requires_rating',
            'seller_rating',
            'total_reviews',
            'verified_seller',
            'email_verified',
            'is_paid_account',
            'max_images_per_post',
            'max_post_count',
            'max_clutch_animals',
            'can_start_auction',
        ]


class PublicSellerSerializer(serializers.ModelSerializer):
    """
    The `seller` object embedded in listings and auctions: who they are and their standing. Never contact
    details (buyers reach sellers through the /contact/ action) or plan internals such as limits.
    """
    display_name = serializers.CharField(source='get_display_name', read_only=True)
    is_commercial = serializers.BooleanField(read_only=True)
    # Whether "Message seller on LINE" is offered. Only a yes/no: the LINE ID itself comes from the
    # listing's line-chat action, to signed-in buyers only.
    line_chat = serializers.SerializerMethodField()

    class Meta:
        model = Account
        fields = ['id', 'username', 'display_name', 'is_commercial', 'verified_seller', 'seller_rating', 'total_reviews', 'line_chat', 'away']
        read_only_fields = fields

    # Away mode (seller tools): {until, message} while the seller is away, else null.
    away = serializers.SerializerMethodField()

    def get_line_chat(self, obj):
        return bool(obj.line_chat_url) and not obj.is_away

    def get_away(self, obj):
        if not obj.is_away:
            return None
        return {'until': obj.away_until.isoformat() if obj.away_until else None, 'message': obj.away_message}


class SellerProfileSerializer(serializers.ModelSerializer):
    """A seller's public page (/api/v1/sellers/<id>/): who they are and their track record, never contact details."""
    display_name = serializers.CharField(source='get_display_name', read_only=True)
    is_commercial = serializers.BooleanField(read_only=True)
    member_since = serializers.DateTimeField(source='date_joined', read_only=True)
    live_animal_count = serializers.IntegerField(read_only=True)
    equipment_count = serializers.IntegerField(read_only=True)
    # For the signed-in viewer: may they review this seller, and their review if they wrote one.
    can_review = serializers.SerializerMethodField()
    my_review = serializers.SerializerMethodField()
    # Auction wins they didn't pay for, as reported by sellers (a count only; staff can clear one).
    bidding_strikes = serializers.SerializerMethodField()
    follower_count = serializers.SerializerMethodField()
    is_following = serializers.SerializerMethodField()
    # The shop page extras (shop app): banner, story and breeding animals.
    shop = serializers.SerializerMethodField()
    # Whether the viewer is this seller, so the page can offer "Edit shop page".
    is_own = serializers.SerializerMethodField()

    class Meta:
        model = Account
        fields = [
            'id', 'username', 'display_name', 'account_type', 'is_commercial', 'verified_seller',
            'seller_rating', 'total_reviews', 'bio', 'member_since', 'live_animal_count', 'equipment_count',
            'can_review', 'my_review', 'bidding_strikes', 'follower_count', 'is_following', 'shop', 'is_own', 'away',
        ]
        read_only_fields = fields

    away = serializers.SerializerMethodField()

    def get_away(self, obj):
        return PublicSellerSerializer.get_away(self, obj)

    def _viewer(self):
        request = self.context.get('request')
        return request.user if request else None

    def get_bidding_strikes(self, seller):
        from auction.models import BiddingStrike

        return BiddingStrike.active_count(seller)

    def get_shop(self, seller):
        from shop.serializers import public_shop

        return public_shop(seller, self.context.get('request'))

    def get_is_own(self, seller):
        viewer = self._viewer()
        return bool(viewer and viewer.is_authenticated and viewer.pk == seller.pk)

    def get_follower_count(self, seller):
        return seller.followers.count()

    def get_is_following(self, seller):
        viewer = self._viewer()
        if not viewer or not viewer.is_authenticated:
            return False
        return seller.followers.filter(follower=viewer).exists()

    def get_can_review(self, seller):
        viewer = self._viewer()
        return bool(viewer) and reviews.can_review(viewer, seller)

    def get_my_review(self, seller):
        viewer = self._viewer()
        if not viewer or not viewer.is_authenticated:
            return None
        review = Review.objects.filter(seller=seller, reviewer=viewer).first()
        return ReviewSerializer(review, context=self.context).data if review else None


class ReviewSerializer(NoContactTextMixin, serializers.ModelSerializer):
    contact_free_fields = ('comment',)
    """A review as anyone sees it. Reviewers appear by username only: their real name stays private."""
    reviewer = serializers.CharField(source='reviewer.username', read_only=True)
    is_mine = serializers.SerializerMethodField()

    class Meta:
        model = Review
        fields = ['id', 'reviewer', 'rating', 'comment', 'created_at', 'updated_at', 'is_mine']
        read_only_fields = ['id', 'reviewer', 'created_at', 'updated_at', 'is_mine']
        extra_kwargs = {'rating': {'min_value': 1, 'max_value': 5}}

    def get_is_mine(self, review):
        request = self.context.get('request')
        return bool(request and request.user.is_authenticated and review.reviewer_id == request.user.id)


class ProfileAccountSerializer(NoContactTextMixin, AccountSerializer):
    """The signed-in user's own profile (/api/v1/account/profile/). Private contact fields live only here,
    never on a serializer anyone else can read."""
    # Shown on the public seller page; the contact fields below are where contact details belong.
    contact_free_fields = ('first_name', 'last_name', 'bio')
    post_count = serializers.SerializerMethodField()
    remaining_post_count = serializers.SerializerMethodField()
    # The fee an auction started now would keep (null if this account can't start auctions), and when
    # the account's launch offer of no auction fee ends (null if it has none).
    auction_fee_rate = serializers.SerializerMethodField()
    launch_offer_ends_at = serializers.SerializerMethodField()
    # False for accounts made with Google sign-in that haven't set a password: they set one by email link.
    has_password = serializers.SerializerMethodField()
    # How often the username may change (0: any time), and when it next may (null: now).
    username_change_days = serializers.SerializerMethodField()
    username_change_available_at = serializers.SerializerMethodField()
    # Bidding needs a verified phone (account/phone.py); unpaid wins reported by sellers count as strikes.
    phone_verified = serializers.BooleanField(read_only=True)
    bidding_strikes = serializers.SerializerMethodField()
    bidding_strike_limit = serializers.SerializerMethodField()
    # The user's invite code and how many people joined with it.
    referral_code = serializers.SerializerMethodField()
    referral_count = serializers.SerializerMethodField()
    # One short video per listing (post/videos.py): its limits, so the editor can check before uploading.
    max_video_seconds = serializers.SerializerMethodField()
    max_video_mb = serializers.SerializerMethodField()

    def get_max_video_seconds(self, obj):
        return settings.LISTING_VIDEO_MAX_SECONDS

    def get_max_video_mb(self, obj):
        return settings.LISTING_VIDEO_MAX_MB

    class Meta(AccountSerializer.Meta):
        fields = AccountSerializer.Meta.fields + [
            'first_name', 'last_name', 'phone_number', 'line_id', 'contact_email', 'instagram', 'facebook',
            'post_count', 'remaining_post_count', 'auction_fee_rate', 'launch_offer_ends_at',
            'has_password', 'username_change_days', 'username_change_available_at', 'line_linked',
            'line_chat_enabled', 'phone_verified', 'bidding_strikes', 'bidding_strike_limit',
            'referral_code', 'referral_count', 'max_video_seconds', 'max_video_mb',
        ]
        read_only_fields = AccountSerializer.Meta.read_only_fields + [
            'post_count', 'remaining_post_count', 'auction_fee_rate', 'launch_offer_ends_at',
            'has_password', 'username_change_days', 'username_change_available_at', 'line_linked',
            'phone_verified', 'bidding_strikes', 'bidding_strike_limit', 'referral_code', 'referral_count',
        ]

    def get_referral_code(self, account):
        return account.ensure_referral_code()

    def get_referral_count(self, account):
        return account.referrals.count()

    def validate_username(self, value):
        account = self.instance
        if account is None or value == account.username:
            return value
        # Usernames are public on every listing, so they can't carry a phone number or email.
        reject_contact_details(value)
        available = usernames.next_change_at(account)
        if available:
            raise serializers.ValidationError(_('You can change your username again on %(date)s.') % {
                'date': formats.date_format(timezone.localtime(available), 'DATE_FORMAT'),
            })
        if usernames.username_taken(value, account):
            raise serializers.ValidationError(_('Username already exists.'))
        return value

    def validate_line_id(self, value):
        # LINE IDs are 4–20 letters, digits, dots, dashes and underscores; official accounts start with @.
        value = (value or '').strip()
        unchanged = self.instance is not None and value == (self.instance.line_id or '')
        if value and not unchanged and not re.fullmatch(r'@?[A-Za-z0-9._-]{3,20}', value):
            raise serializers.ValidationError(_('Enter a LINE ID using letters, numbers, dots, dashes or underscores.'))
        return value or None

    def validate(self, attrs):
        attrs = super().validate(attrs)
        line_id = attrs['line_id'] if 'line_id' in attrs else getattr(self.instance, 'line_id', None)
        enabled = attrs.get('line_chat_enabled', getattr(self.instance, 'line_chat_enabled', False))
        if enabled and not line_id:
            if attrs.get('line_chat_enabled'):
                raise serializers.ValidationError({'line_chat_enabled': _('Add your LINE ID first.')})
            attrs['line_chat_enabled'] = False  # clearing the LINE ID turns LINE messages off
        return attrs

    def validate_email(self, value):
        # Email addresses sign people in (authentication.serializers.LoginSerializer), so two accounts
        # can't share one.
        if value and Account.objects.filter(email__iexact=value).exclude(pk=getattr(self.instance, 'pk', None)).exists():
            raise serializers.ValidationError(_('Email already registered.'))
        return value

    def update(self, instance, validated_data):
        # A new address has to be confirmed like the first one; the old confirmation doesn't carry over.
        new_email = validated_data.get('email')
        email_changed = new_email is not None and new_email.lower() != (instance.email or '').lower()
        if email_changed:
            validated_data['email_verified'] = False
        # A typed number isn't verified: the text-message code has to be entered again (account/phone.py).
        if 'phone_number' in validated_data and (validated_data['phone_number'] or '') != (instance.phone_number or ''):
            instance.phone_verified_at = None
        old_username = instance.username
        account = super().update(instance, validated_data)
        if account.username != old_username:
            usernames.record_change(account, old_username)
        if email_changed:
            from authentication.emails import send_verification_email

            send_verification_email(account)
        return account

    def get_post_count(self, account):
        from post.models import EquipmentPost, LiveAnimalPost

        return LiveAnimalPost.objects.filter(account=account).count() + EquipmentPost.objects.filter(account=account).count()

    def get_remaining_post_count(self, account):
        return max(0, account.max_post_count - self.get_post_count(account))

    def get_auction_fee_rate(self, account):
        from auction.services import fee_rate_for

        rate = fee_rate_for(account) if account.can_start_auction else None
        return str(rate) if rate is not None else None

    def get_bidding_strikes(self, account):
        from auction.models import BiddingStrike

        return BiddingStrike.active_count(account)

    def get_bidding_strike_limit(self, account):
        return settings.BIDDING_STRIKE_LIMIT

    def get_has_password(self, account):
        return account.has_usable_password()

    def get_username_change_days(self, account):
        return settings.USERNAME_CHANGE_DAYS

    def get_username_change_available_at(self, account):
        available = usernames.next_change_at(account)
        return serializers.DateTimeField().to_representation(available) if available else None

    def get_launch_offer_ends_at(self, account):
        from auction.services import launch_offer_ends

        ends = launch_offer_ends(account)
        return serializers.DateTimeField().to_representation(ends) if ends and ends > timezone.now() else None
