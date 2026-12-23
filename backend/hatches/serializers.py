from django.conf import settings
from django.db.models import Q
from django.utils.translation import gettext as _
from rest_framework import serializers
from common.contact_text import NoContactTextMixin

from alerts.services import listing_path
from post.models import LiveAnimalPost

from .models import HatchPlan, WaitlistSpot


def spot_position(spot):
    """1 for the first buyer in line. Offered spots stay ahead of everyone who joined later."""
    ahead = Q(created_at__lt=spot.created_at) | Q(created_at=spot.created_at, id__lte=spot.id)
    return spot.plan.spots.exclude(status=WaitlistSpot.Status.REMOVED).filter(ahead).count()


def listing_summary(post):
    if post is None:
        return None
    return {'title': post.title, 'path': listing_path(post), 'image': post.thumbnail or post.image}


class HatchPlanSerializer(NoContactTextMixin, serializers.ModelSerializer):
    contact_free_fields = ('title', 'description', 'female', 'male')
    # The breeder appears by username and id only (a link to their public profile).
    breeder = serializers.CharField(source='account.username', read_only=True)
    breeder_id = serializers.IntegerField(source='account_id', read_only=True)
    species_name = serializers.CharField(source='species.name', read_only=True, default=None)
    queue_count = serializers.IntegerField(read_only=True, default=0)
    is_mine = serializers.SerializerMethodField()
    my_spot = serializers.SerializerMethodField()

    class Meta:
        model = HatchPlan
        fields = [
            'id', 'title', 'species', 'species_name', 'female', 'male', 'description', 'expected_hatch',
            'price_from', 'price_to', 'location', 'max_spots', 'status', 'breeder', 'breeder_id',
            'queue_count', 'is_mine', 'my_spot', 'created_at',
        ]
        read_only_fields = ['id', 'species_name', 'breeder', 'breeder_id', 'queue_count', 'is_mine', 'my_spot', 'created_at']
        extra_kwargs = {
            'species': {'required': True, 'allow_null': False},
            'price_from': {'min_value': 0},
            'price_to': {'min_value': 0},
            'max_spots': {'min_value': 1, 'max_value': 500},
        }

    def _viewer(self):
        request = self.context.get('request')
        return request.user if request and request.user.is_authenticated else None

    def get_is_mine(self, plan):
        viewer = self._viewer()
        return bool(viewer and plan.account_id == viewer.pk)

    def get_my_spot(self, plan):
        viewer = self._viewer()
        if not viewer or plan.account_id == viewer.pk:
            return None
        spots = getattr(plan, 'viewer_spots', None)
        spot = spots[0] if spots else None if spots is not None else plan.spots.filter(account=viewer).first()
        if spot is None:
            return None
        return {
            'status': spot.status,
            'position': spot_position(spot) if spot.status != WaitlistSpot.Status.REMOVED else None,
            'note': spot.note,
            'offer_message': spot.offer_message,
            'listing': listing_summary(spot.live_animal_post),
            'joined_at': spot.created_at,
        }

    def validate(self, attrs):
        price_from = attrs.get('price_from', getattr(self.instance, 'price_from', None))
        price_to = attrs.get('price_to', getattr(self.instance, 'price_to', None))
        if price_from is not None and price_to is not None and price_to < price_from:
            raise serializers.ValidationError({'price_to': [_('The top of the price range must not be below the bottom.')]})
        reopening = self.instance is not None and not self.instance.is_open and attrs.get('status', HatchPlan.Status.CLOSED) != HatchPlan.Status.CLOSED
        if self.instance is None or reopening:
            request = self.context['request']
            open_plans = HatchPlan.objects.filter(account=request.user).exclude(status=HatchPlan.Status.CLOSED)
            if open_plans.count() >= settings.HATCH_PLAN_MAX_OPEN:
                raise serializers.ValidationError({
                    'detail': _('You can have %(count)s open hatch waitlists at a time. Close one first.') % {'count': settings.HATCH_PLAN_MAX_OPEN},
                })
        return attrs


class WaitlistSpotSerializer(serializers.ModelSerializer):
    """A spot as the breeder sees it: who is waiting, in order, and what they hope for."""
    buyer = serializers.CharField(source='account.username', read_only=True)
    position = serializers.SerializerMethodField()
    listing = serializers.SerializerMethodField()

    class Meta:
        model = WaitlistSpot
        fields = ['id', 'buyer', 'note', 'status', 'position', 'offer_message', 'listing', 'offered_at', 'created_at']
        read_only_fields = fields

    def get_position(self, spot):
        return self.context.get('positions', {}).get(spot.pk)

    def get_listing(self, spot):
        return listing_summary(spot.live_animal_post)


class JoinWaitlistSerializer(serializers.Serializer):
    note = serializers.CharField(max_length=300, required=False, allow_blank=True, default='')


class OfferSpotSerializer(serializers.Serializer):
    message = serializers.CharField(max_length=1000, required=False, allow_blank=True, default='')
    listing_id = serializers.IntegerField(required=False, allow_null=True)

    def validate_listing_id(self, listing_id):
        if listing_id is None:
            return None
        # Only one of the breeder's own listings that's still on the marketplace.
        post = LiveAnimalPost.objects.filter(
            pk=listing_id, account=self.context['request'].user, is_hidden=False,
        ).exclude(status__in=[LiveAnimalPost.Status.SOLD, LiveAnimalPost.Status.EXPIRED]).first()
        if post is None:
            raise serializers.ValidationError(_('Pick one of your own listings that is for sale.'))
        return post
