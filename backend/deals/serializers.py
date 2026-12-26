from datetime import timedelta

from django.db.models import Avg, Count, Q
from django.utils.translation import gettext as _
from rest_framework import serializers

from alerts.services import listing_path
from common.contact_text import reject_contact_details

from . import checklist
from .models import BuyerReview, Deal, DealMessage, ExpoPickup, ListingQuestion, Offer


def buyer_summary(account):
    """A buyer's public track record: sellers' ratings, no-shows and completed deals. No contact details."""
    stats = BuyerReview.objects.filter(buyer=account).aggregate(
        average=Avg('rating'), count=Count('id'), no_shows=Count('id', filter=Q(no_show=True)),
    )
    return {
        'rating': round(stats['average'], 2) if stats['average'] is not None else None,
        'reviews': stats['count'],
        'no_shows': stats['no_shows'],
        'completed_deals': Deal.objects.filter(buyer=account, status=Deal.Status.COMPLETED).count(),
    }


def expo_summary(expo):
    if expo is None:
        return None
    return {'id': expo.pk, 'name_en': expo.name_en, 'name_zh': expo.name_zh, 'starts_on': expo.starts_on,
            'ends_on': expo.ends_on, 'venue': expo.venue, 'city': expo.city}


def listing_summary(link):
    post = link.post
    animal = link.clutch_animal
    return {
        'type': 'equipment' if link.is_equipment else 'live_animal',
        'id': post.pk if post else None,
        'title': link.title,
        'path': listing_path(post) if post else None,
        'thumbnail': (post.thumbnail or post.image) if post else '',
        'price': str(post.price) if post and post.price is not None else None,
        'status': post.status if post else None,
        'clutch_animal': {'id': animal.pk, 'label': str(animal)} if animal else None,
    }


def _viewer(serializer):
    request = serializer.context.get('request')
    return request.user if request and request.user.is_authenticated else None


class OfferSerializer(serializers.ModelSerializer):
    listing = serializers.SerializerMethodField()
    buyer = serializers.SerializerMethodField()
    seller = serializers.SerializerMethodField()
    my_side = serializers.SerializerMethodField()
    turn = serializers.SerializerMethodField()
    deal_id = serializers.SerializerMethodField()
    pickup_expo = serializers.SerializerMethodField()

    class Meta:
        model = Offer
        fields = [
            'id', 'kind', 'status', 'amount', 'swap_description', 'last_by', 'turn', 'my_side', 'history',
            'expires_at', 'created_at', 'updated_at', 'listing', 'buyer', 'seller', 'deal_id', 'pickup_expo',
        ]
        read_only_fields = fields

    def get_listing(self, offer):
        return listing_summary(offer)

    def get_buyer(self, offer):
        # The seller sees who's offering and their record as a buyer, to decide whether to accept.
        return {'id': offer.buyer_id, 'username': offer.buyer.username, **buyer_summary(offer.buyer)}

    def get_seller(self, offer):
        return {'id': offer.seller_id, 'username': offer.seller.username}

    def get_my_side(self, offer):
        viewer = _viewer(self)
        if viewer is None:
            return None
        return Offer.Side.BUYER if viewer.pk == offer.buyer_id else Offer.Side.SELLER

    def get_turn(self, offer):
        return offer.turn() if offer.status == Offer.Status.PENDING else None

    def get_pickup_expo(self, offer):
        return expo_summary(offer.pickup_expo)

    def get_deal_id(self, offer):
        deal = getattr(offer, 'deal', None)
        return deal.pk if deal else None


class OfferCreateSerializer(serializers.Serializer):
    listing_type = serializers.ChoiceField(choices=['live_animal', 'equipment'])
    listing_id = serializers.IntegerField()
    clutch_animal = serializers.IntegerField(required=False, allow_null=True)
    kind = serializers.ChoiceField(choices=Offer.Kind.choices, default=Offer.Kind.PRICE)
    amount = serializers.DecimalField(max_digits=10, decimal_places=2, required=False, allow_null=True, min_value=0)
    # Both reach the seller before any deal exists, so they may not carry contact details.
    swap_description = serializers.CharField(max_length=500, required=False, allow_blank=True, default='',
                                             validators=[reject_contact_details])
    message = serializers.CharField(max_length=500, required=False, allow_blank=True, default='',
                                    validators=[reject_contact_details])
    pickup_expo = serializers.IntegerField(required=False, allow_null=True)


class OfferMoveSerializer(serializers.Serializer):
    amount = serializers.DecimalField(max_digits=10, decimal_places=2, required=False, allow_null=True, min_value=0)
    message = serializers.CharField(max_length=500, required=False, allow_blank=True, default='',
                                    validators=[reject_contact_details])


class DealMessageSerializer(serializers.ModelSerializer):
    author = serializers.CharField(source='author.username', read_only=True)
    is_mine = serializers.SerializerMethodField()

    class Meta:
        model = DealMessage
        fields = ['id', 'author', 'is_mine', 'text', 'created_at']
        read_only_fields = ['id', 'author', 'is_mine', 'created_at']

    def get_is_mine(self, message):
        viewer = _viewer(self)
        return bool(viewer and viewer.pk == message.author_id)


class DealSerializer(serializers.ModelSerializer):
    listing = serializers.SerializerMethodField()
    my_side = serializers.SerializerMethodField()
    counterpart = serializers.SerializerMethodField()
    checklist = serializers.SerializerMethodField()
    meetup_expo = serializers.SerializerMethodField()
    meetup_proposed_by_me = serializers.SerializerMethodField()
    guarantee_until = serializers.SerializerMethodField()
    can_review = serializers.SerializerMethodField()

    class Meta:
        model = Deal
        fields = [
            'id', 'status', 'my_side', 'listing', 'price', 'swap_description', 'reserved_until', 'extended',
            'cancel_reason', 'cancel_note', 'counterpart',
            'meetup_place', 'meetup_at', 'meetup_expo', 'meetup_proposed_by_me', 'meetup_confirmed_at',
            'checklist', 'seller_checks', 'buyer_checks', 'seller_note', 'buyer_note',
            'seller_confirmed_at', 'buyer_confirmed_at', 'health_guarantee_days', 'guarantee_terms', 'guarantee_until',
            'care_notes', 'can_review', 'created_at', 'completed_at',
        ]
        read_only_fields = fields

    def _side(self, deal):
        viewer = _viewer(self)
        return deal.side_of(viewer) if viewer else None

    def get_listing(self, deal):
        return listing_summary(deal)

    def get_my_side(self, deal):
        return self._side(deal)

    def get_counterpart(self, deal):
        """
        The other side. Their contact details only while the deal is reserved or done: that's the one
        place a seller's details reach a buyer, and only after the seller accepted (AGENTS.md §3).
        """
        viewer = _viewer(self)
        if viewer is None:
            return None
        other = deal.other_party(viewer)
        data = {'id': other.pk, 'username': other.username}
        if deal.side_of(viewer) == Offer.Side.SELLER:
            data['buyer_record'] = buyer_summary(other)
        if deal.status in (Deal.Status.RESERVED, Deal.Status.COMPLETED):
            data['contact'] = other.contact_details()
        return data

    def get_checklist(self, deal):
        return checklist.as_list(deal)

    def get_meetup_expo(self, deal):
        return expo_summary(deal.meetup_expo)

    def get_meetup_proposed_by_me(self, deal):
        viewer = _viewer(self)
        return bool(viewer and deal.meetup_proposed_by_id == viewer.pk)

    def get_guarantee_until(self, deal):
        if deal.completed_at is None or not deal.health_guarantee_days:
            return None
        return deal.completed_at + timedelta(days=deal.health_guarantee_days)

    def get_can_review(self, deal):
        """Whether the viewer may review the other side now (sellers: after any deal; buyers: once handed over)."""
        side = self._side(deal)
        if side == Offer.Side.SELLER:
            return deal.status != Deal.Status.RESERVED
        if side == Offer.Side.BUYER:
            return deal.status == Deal.Status.COMPLETED
        return False


class ReserveSerializer(serializers.Serializer):
    inquiry = serializers.IntegerField()
    clutch_animal = serializers.IntegerField(required=False, allow_null=True)
    price = serializers.DecimalField(max_digits=10, decimal_places=2, required=False, allow_null=True, min_value=0)


class MeetupSerializer(serializers.Serializer):
    # Private to the two sides of the deal, so a place may be as specific as they like.
    meetup_place = serializers.CharField(max_length=200, required=False, allow_blank=True, default='')
    meetup_at = serializers.DateTimeField()
    meetup_expo = serializers.IntegerField(required=False, allow_null=True)


class HandoverSerializer(serializers.Serializer):
    checks = serializers.ListField(child=serializers.CharField(max_length=40), max_length=20, required=False, default=list)
    note = serializers.CharField(max_length=500, required=False, allow_blank=True, default='')


class QuestionSerializer(serializers.ModelSerializer):
    asker = serializers.CharField(source='asker.username', read_only=True)
    is_mine = serializers.SerializerMethodField()
    listing_type = serializers.ChoiceField(choices=['live_animal', 'equipment'], write_only=True)
    listing_id = serializers.IntegerField(write_only=True)
    # Public text: no contact details either way (AGENTS.md §3, scrapers).
    question = serializers.CharField(max_length=500, validators=[reject_contact_details])

    class Meta:
        model = ListingQuestion
        fields = ['id', 'asker', 'is_mine', 'question', 'answer', 'answered_at', 'is_hidden', 'created_at',
                  'listing_type', 'listing_id']
        read_only_fields = ['id', 'asker', 'is_mine', 'answer', 'answered_at', 'is_hidden', 'created_at']

    def get_is_mine(self, question):
        viewer = _viewer(self)
        return bool(viewer and viewer.pk == question.asker_id)

    def validate_question(self, value):
        value = value.strip()
        if len(value) < 3:
            raise serializers.ValidationError(_('Write your question first.'))
        return value


class AnswerSerializer(serializers.Serializer):
    answer = serializers.CharField(max_length=1000, validators=[reject_contact_details])


class BuyerReviewSerializer(serializers.ModelSerializer):
    seller = serializers.CharField(source='seller.username', read_only=True)
    seller_id = serializers.IntegerField(read_only=True)
    comment = serializers.CharField(max_length=1000, required=False, allow_blank=True, default='',
                                    validators=[reject_contact_details])

    class Meta:
        model = BuyerReview
        fields = ['id', 'seller', 'seller_id', 'rating', 'comment', 'no_show', 'created_at', 'updated_at']
        read_only_fields = ['id', 'seller', 'seller_id', 'created_at', 'updated_at']
        extra_kwargs = {'rating': {'min_value': 1, 'max_value': 5}}


class ExpoPickupSerializer(serializers.ModelSerializer):
    """A listing coming to an expo. Written as {expo, listing_type, listing_id}."""
    expo = serializers.SerializerMethodField()
    listing = serializers.SerializerMethodField()
    seller = serializers.CharField(source='seller.username', read_only=True)
    is_mine = serializers.SerializerMethodField()

    class Meta:
        model = ExpoPickup
        fields = ['id', 'expo', 'listing', 'seller', 'is_mine', 'created_at']
        read_only_fields = fields

    def get_expo(self, pickup):
        return expo_summary(pickup.expo)

    def get_listing(self, pickup):
        post = pickup.post
        return {
            'type': 'equipment' if pickup.equipment_post_id else 'live_animal',
            'id': post.pk, 'title': post.title, 'path': listing_path(post),
            'thumbnail': post.thumbnail or post.image, 'price': str(post.price) if post.price is not None else None,
            'status': post.status, 'location': post.location,
            'species_name': getattr(getattr(post, 'species', None), 'name', None),
        }

    def get_is_mine(self, pickup):
        viewer = _viewer(self)
        return bool(viewer and pickup.seller_id == viewer.pk)


class ExpoPickupCreateSerializer(serializers.Serializer):
    expo = serializers.IntegerField()
    listing_type = serializers.ChoiceField(choices=['live_animal', 'equipment'])
    listing_id = serializers.IntegerField()
