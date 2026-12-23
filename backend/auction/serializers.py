from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework import serializers

from account.serializers import PublicSellerSerializer
from post.models import EquipmentPost, LiveAnimalPost
from post.serializer import LiveAnimalPostSerializer
from . import orders
from .models import Auction, AuctionWatch, Bid, BiddingStrike, BuyNowPurchase, Deposit, MaxBid, Order, SellerBond
from .services import deposit_amount_for, fee_rate_for, new_auction_payment_mode


def money(value):
    # Same "1234.50" format as the DecimalFields (SQLite returns aggregates like Max() unscaled).
    return str(Decimal(value).quantize(Decimal('0.01')))


class DepositSerializer(serializers.ModelSerializer):
    class Meta:
        model = Deposit
        fields = ['id', 'auction', 'amount', 'currency', 'status', 'created_at', 'updated_at']
        read_only_fields = fields


class BuyNowPurchaseSerializer(serializers.ModelSerializer):
    class Meta:
        model = BuyNowPurchase
        fields = ['id', 'auction', 'amount', 'currency', 'status', 'paid_at', 'created_at']
        read_only_fields = fields


class BidSerializer(serializers.ModelSerializer):
    # Bidders are kept anonymous to each other; a bidder can still spot their own bids.
    is_mine = serializers.SerializerMethodField()

    # Optional: the most the bidder will pay; the site then bids for them (services.place_bid). Write-only:
    # nobody, not even the bidder's own bid list, shows it back except `my_max_bid` on the auction.
    max_amount = serializers.DecimalField(max_digits=10, decimal_places=2, write_only=True, required=False, allow_null=True, min_value=Decimal('1'))

    class Meta:
        model = Bid
        fields = ['id', 'amount', 'max_amount', 'is_automatic', 'created_at', 'is_mine']
        read_only_fields = ['id', 'is_automatic', 'created_at', 'is_mine']

    def get_is_mine(self, obj):
        user = self.context['request'].user
        return user.is_authenticated and obj.bidder_id == user.id


class AuctionSerializer(serializers.ModelSerializer):
    seller = PublicSellerSerializer(read_only=True)
    listing = serializers.SerializerMethodField()
    is_seller = serializers.SerializerMethodField()
    live_animal_post = serializers.PrimaryKeyRelatedField(queryset=LiveAnimalPost.objects.all(), required=False, allow_null=True)
    equipment_post = serializers.PrimaryKeyRelatedField(queryset=EquipmentPost.objects.all(), required=False, allow_null=True)
    starts_at = serializers.DateTimeField(required=False)
    is_open = serializers.BooleanField(read_only=True)
    bid_count = serializers.SerializerMethodField()
    current_price = serializers.SerializerMethodField()
    minimum_next_bid = serializers.SerializerMethodField()
    winning_bid_amount = serializers.DecimalField(source='winning_bid.amount', max_digits=10, decimal_places=2, read_only=True, default=None)
    buy_now_price = serializers.DecimalField(max_digits=10, decimal_places=2, required=False, allow_null=True, min_value=Decimal('1'))
    buy_now_available = serializers.SerializerMethodField()
    pending_buy_now_count = serializers.SerializerMethodField()
    sold_via = serializers.SerializerMethodField()
    sold_price = serializers.DecimalField(max_digits=10, decimal_places=2, read_only=True)
    # The auction sold but the sale fell through (see orders.sale_fell_through): show it as unsold.
    sale_fell_through = serializers.SerializerMethodField()
    my_deposit = serializers.SerializerMethodField()
    my_purchase = serializers.SerializerMethodField()
    # Anti-sniping rule (settings, same for every auction), so the bid form can explain late bids.
    extend_window_minutes = serializers.SerializerMethodField()
    extend_by_minutes = serializers.SerializerMethodField()
    # The reserve itself is only shown to the seller; everyone sees whether there is one and if it's met.
    reserve_price = serializers.DecimalField(max_digits=10, decimal_places=2, required=False, allow_null=True, min_value=Decimal('1'))
    has_reserve = serializers.SerializerMethodField()
    reserve_met = serializers.SerializerMethodField()
    my_max_bid = serializers.SerializerMethodField()
    is_leading = serializers.SerializerMethodField()
    is_watching = serializers.SerializerMethodField()
    watcher_count = serializers.SerializerMethodField()

    class Meta:
        model = Auction
        fields = [
            'id', 'seller', 'is_seller', 'live_animal_post', 'equipment_post', 'listing',
            'starting_price', 'min_increment', 'payment_mode', 'deposit_amount', 'currency', 'starts_at', 'ends_at',
            'status', 'is_open', 'bid_count', 'current_price', 'minimum_next_bid', 'winning_bid_amount',
            'buy_now_price', 'buy_now_available', 'pending_buy_now_count', 'sold_via', 'sold_price', 'sale_fell_through',
            'my_deposit', 'my_purchase', 'extend_window_minutes', 'extend_by_minutes', 'created_at',
            'reserve_price', 'has_reserve', 'reserve_met', 'my_max_bid', 'is_leading', 'is_watching', 'watcher_count',
            'relisted_from',
        ]
        read_only_fields = ['id', 'payment_mode', 'deposit_amount', 'currency', 'status', 'created_at', 'relisted_from']

    def to_representation(self, obj):
        data = super().to_representation(obj)
        if not self.get_is_seller(obj):
            data['reserve_price'] = None
        return data

    def get_has_reserve(self, obj):
        return obj.reserve_price is not None

    def get_reserve_met(self, obj):
        if obj.reserve_price is None:
            return None
        top_bid = self._top_bid(obj)
        return top_bid is not None and Decimal(top_bid) >= obj.reserve_price

    def _viewer(self):
        user = self.context['request'].user
        return user if user.is_authenticated else None

    def get_my_max_bid(self, obj):
        user = self._viewer()
        if user is None:
            return None
        if hasattr(obj, 'my_max_bids'):
            max_bid = obj.my_max_bids[0] if obj.my_max_bids else None
        else:
            max_bid = MaxBid.objects.filter(auction=obj, bidder=user).first()
        return money(max_bid.amount) if max_bid else None

    def get_is_leading(self, obj):
        user = self._viewer()
        if user is None:
            return False
        if hasattr(obj, 'top_bidder_id'):
            return obj.top_bidder_id == user.id
        top = obj.highest_bid
        return top is not None and top.bidder_id == user.id

    def get_is_watching(self, obj):
        user = self._viewer()
        if user is None:
            return False
        if hasattr(obj, 'my_watches'):
            return bool(obj.my_watches)
        return AuctionWatch.objects.filter(auction=obj, account=user).exists()

    def get_watcher_count(self, obj):
        # Only the seller sees how many people follow their auction.
        if not self.get_is_seller(obj):
            return None
        return obj.watch_count if hasattr(obj, 'watch_count') else obj.watches.count()
        extra_kwargs = {
            'starting_price': {'min_value': Decimal('1')},
            'min_increment': {'min_value': Decimal('1')},
        }

    def get_extend_window_minutes(self, obj):
        return settings.AUCTION_EXTEND_WINDOW_MINUTES

    def get_extend_by_minutes(self, obj):
        return settings.AUCTION_EXTEND_BY_MINUTES

    def get_listing(self, obj):
        # Enough of the listing to draw an auction card; the full listing (description, care notes,
        # gallery) comes from the listing endpoints. Contact details are never included.
        post = obj.post
        summary = {
            'id': post.id,
            'category': 'live_animal' if obj.live_animal_post_id else 'equipment',
            'title': post.title,
            'image': post.image,
            'location': post.location,
        }
        if obj.live_animal_post_id:
            summary.update({
                'species_name': post.species.name if post.species else None,
                'sex': post.sex,
                'life_stage': post.life_stage,
                'genes': LiveAnimalPostSerializer().get_genes(post),
            })
        return summary

    def get_is_seller(self, obj):
        user = self.context['request'].user
        return user.is_authenticated and obj.seller_id == user.id

    # bid_count / top_bid / my_deposits are annotated or prefetched by AuctionViewSet.get_queryset();
    # the fallbacks cover freshly created instances.
    def get_bid_count(self, obj):
        return obj.bid_count if hasattr(obj, 'bid_count') else obj.bids.count()

    def get_current_price(self, obj):
        top_bid = self._top_bid(obj)
        return None if top_bid is None else money(top_bid)

    def get_minimum_next_bid(self, obj):
        top_bid = self._top_bid(obj)
        return money(obj.starting_price if top_bid is None else top_bid + obj.min_increment)

    @staticmethod
    def _top_bid(obj):
        return obj.top_bid if hasattr(obj, 'top_bid') else obj.current_price

    def get_buy_now_available(self, obj):
        top_bid = self._top_bid(obj)
        return obj.buy_now_open(None if top_bid is None else Decimal(top_bid))

    def get_pending_buy_now_count(self, obj):
        # How many buyers are paying the buy-now price right now, so the page can warn that it's a race.
        if hasattr(obj, 'pending_buy_now'):
            return obj.pending_buy_now
        return obj.purchases.filter(status=BuyNowPurchase.Status.PENDING).count()

    def get_sale_fell_through(self, obj):
        if obj.status != Auction.Status.ENDED or not (obj.winning_bid_id or obj.winning_purchase_id):
            return False
        return orders.sale_fell_through(obj)

    def get_sold_via(self, obj):
        if obj.winning_purchase_id:
            return 'buy_now'
        return 'bid' if obj.winning_bid_id else None

    def get_my_purchase(self, obj):
        user = self.context['request'].user
        if not user.is_authenticated:
            return None
        if hasattr(obj, 'my_purchases'):
            purchase = obj.my_purchases[0] if obj.my_purchases else None
        else:
            purchase = obj.purchases.filter(buyer=user).order_by('-created_at').first()
        return BuyNowPurchaseSerializer(purchase).data if purchase else None

    def get_my_deposit(self, obj):
        user = self.context['request'].user
        if not user.is_authenticated:
            return None
        if hasattr(obj, 'my_deposits'):
            deposit = obj.my_deposits[0] if obj.my_deposits else None
        else:
            deposit = obj.deposits.filter(account=user).first()
        return DepositSerializer(deposit).data if deposit else None

    def validate(self, attrs):
        user = self.context['request'].user
        live_animal_post = attrs.get('live_animal_post')
        equipment_post = attrs.get('equipment_post')

        if bool(live_animal_post) == bool(equipment_post):
            raise serializers.ValidationError({
                'detail': _('Choose exactly one listing to auction.'),
            })
        post = live_animal_post or equipment_post
        if post.account_id != user.id:
            raise serializers.ValidationError({
                'detail': _('You can only auction your own listings.'),
            })
        if post.status == post.Status.SOLD:
            raise serializers.ValidationError({'detail': _("A sold listing can't be auctioned.")})
        if live_animal_post and live_animal_post.is_rehoming:
            raise serializers.ValidationError({'detail': _("A rehoming listing is a free adoption, so it can't be auctioned.")})
        if live_animal_post and live_animal_post.clutch_animals.exists():
            raise serializers.ValidationError({'detail': _("A clutch listing can't be auctioned. Auction one animal as its own listing.")})
        if live_animal_post and live_animal_post.species_id is None:
            raise serializers.ValidationError({
                'detail': _("This listing's species is still being reviewed. It can be auctioned once it's published."),
            })
        listing_filter = {'live_animal_post': post} if live_animal_post else {'equipment_post': post}
        if Auction.objects.filter(status=Auction.Status.ACTIVE, **listing_filter).exists():
            raise serializers.ValidationError({
                'detail': _('This listing already has an active auction.'),
            })

        buy_now_price = attrs.get('buy_now_price')
        # Buy now means paying us in full up front, which a direct auction (no money through us) can't do.
        if buy_now_price is not None and new_auction_payment_mode() == Auction.PaymentMode.DIRECT:
            raise serializers.ValidationError({
                'buy_now_price': _('Buy now is not available for auctions where the buyer pays the seller directly.'),
            })
        if buy_now_price is not None and buy_now_price <= attrs['starting_price']:
            raise serializers.ValidationError({
                'buy_now_price': _('The buy-now price must be higher than the starting price.'),
            })
        reserve_price = attrs.get('reserve_price')
        if reserve_price is not None and reserve_price <= attrs['starting_price']:
            raise serializers.ValidationError({
                'reserve_price': _('The reserve price must be higher than the starting price.'),
            })
        if reserve_price is not None and buy_now_price is not None and reserve_price > buy_now_price:
            raise serializers.ValidationError({
                'reserve_price': _("The reserve price can't be higher than the buy-now price."),
            })

        now = timezone.now()
        starts_at = attrs.setdefault('starts_at', now)
        ends_at = attrs['ends_at']
        if starts_at < now - timedelta(minutes=5):
            raise serializers.ValidationError({'starts_at': _("An auction can't start in the past.")})
        if ends_at - starts_at < timedelta(hours=settings.AUCTION_MIN_DURATION_HOURS):
            raise serializers.ValidationError({
                'ends_at': _('An auction must run for at least %(hours)s hours.') % {'hours': settings.AUCTION_MIN_DURATION_HOURS},
            })
        if ends_at - starts_at > timedelta(days=settings.AUCTION_MAX_DURATION_DAYS):
            raise serializers.ValidationError({
                'ends_at': _('An auction can run for at most %(days)s days.') % {'days': settings.AUCTION_MAX_DURATION_DAYS},
            })
        return attrs

    def create(self, validated_data):
        validated_data['seller'] = self.context['request'].user
        mode = new_auction_payment_mode()
        validated_data['payment_mode'] = mode
        if mode == Auction.PaymentMode.DIRECT:
            # No deposit, and no fee: the money never passes through us.
            validated_data['deposit_amount'] = Decimal('0')
            validated_data['fee_rate'] = Decimal('0')
        else:
            validated_data['deposit_amount'] = deposit_amount_for(validated_data['starting_price'])
            validated_data['fee_rate'] = fee_rate_for(validated_data['seller'])
        validated_data['currency'] = settings.AUCTION_CURRENCY
        return super().create(validated_data)


class OrderSerializer(serializers.ModelSerializer):
    """An order as its buyer or seller sees it (nobody else can). `role` says which one is looking."""
    listing = serializers.SerializerMethodField()
    role = serializers.SerializerMethodField()
    deposit_amount = serializers.DecimalField(source='deposit.amount', max_digits=10, decimal_places=2, read_only=True, default=None)
    payout = serializers.SerializerMethodField()
    runner_up_amount = serializers.SerializerMethodField()
    counterpart = serializers.SerializerMethodField()
    payment_mode = serializers.CharField(source='auction.payment_mode', read_only=True)
    # For the seller: the buyer's strikes (unpaid auction wins), so they know who they're dealing with.
    buyer_strikes = serializers.SerializerMethodField()

    class Meta:
        model = Order
        fields = [
            'id', 'auction', 'listing', 'role', 'payment_mode', 'buyer_strikes', 'source', 'status', 'price', 'currency', 'deposit_amount',
            'balance', 'balance_status', 'payout', 'payment_due_at', 'handover_due_at', 'confirm_due_at',
            'paid_at', 'handed_over_at', 'completed_at', 'handover_note', 'problem_report',
            'runner_up_decision', 'runner_up_amount', 'counterpart', 'created_at',
        ]
        read_only_fields = fields

    def _viewer(self):
        return self.context['request'].user

    def get_listing(self, obj):
        post = obj.auction.post
        return {'id': post.id, 'title': post.title, 'category': 'live_animal' if obj.auction.live_animal_post_id else 'equipment'}

    def get_role(self, obj):
        return 'buyer' if obj.buyer_id == self._viewer().id else 'seller'

    def get_payout(self, obj):
        # The seller's figure only.
        return money(obj.payout) if obj.auction.seller_id == self._viewer().id else None

    def get_runner_up_amount(self, obj):
        # Shown to the seller while they decide whether to offer the animal to the runner-up.
        if obj.auction.seller_id != self._viewer().id or obj.status != Order.Status.BUYER_DEFAULTED or obj.runner_up_decision:
            return None
        bid = orders.runner_up_bid(obj)
        return money(bid.amount) if bid else None

    def get_buyer_strikes(self, obj):
        if obj.auction.seller_id != self._viewer().id:
            return None
        return BiddingStrike.active_count(obj.buyer)

    def get_counterpart(self, obj):
        return orders.counterpart_contact(obj, self._viewer())


class SellerBondSerializer(serializers.ModelSerializer):
    class Meta:
        model = SellerBond
        fields = ['id', 'amount', 'currency', 'status', 'created_at', 'updated_at']
        read_only_fields = fields
