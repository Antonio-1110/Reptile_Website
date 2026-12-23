from django.conf import settings
from django.utils.translation import gettext as _
from rest_framework import serializers
from common.contact_text import NoContactTextMixin

from alerts.services import listing_path
from post.models import EquipmentPost, LiveAnimalPost

from .models import WantedAd, WantedReply


class WantedAdSerializer(NoContactTextMixin, serializers.ModelSerializer):
    contact_free_fields = ('title', 'description')
    # The buyer appears by username only; replying is how sellers reach them.
    buyer = serializers.CharField(source='account.username', read_only=True)
    species_name = serializers.CharField(source='species.name', read_only=True, default=None)
    reply_count = serializers.IntegerField(read_only=True, default=0)
    is_mine = serializers.SerializerMethodField()
    replied = serializers.SerializerMethodField()

    class Meta:
        model = WantedAd
        fields = [
            'id', 'title', 'description', 'species', 'species_name', 'budget_max', 'location', 'status',
            'buyer', 'reply_count', 'is_mine', 'replied', 'created_at',
        ]
        read_only_fields = ['id', 'buyer', 'species_name', 'reply_count', 'is_mine', 'replied', 'created_at']
        extra_kwargs = {'budget_max': {'min_value': 0}}

    def _viewer(self):
        request = self.context.get('request')
        return request.user if request and request.user.is_authenticated else None

    def get_is_mine(self, ad):
        viewer = self._viewer()
        return bool(viewer and ad.account_id == viewer.pk)

    def get_replied(self, ad):
        viewer = self._viewer()
        if not viewer or ad.account_id == viewer.pk:
            return False
        replied = getattr(ad, 'viewer_replied', None)
        return replied if replied is not None else ad.replies.filter(seller=viewer).exists()

    def validate(self, attrs):
        request = self.context['request']
        if self.instance is None or attrs.get('status') == WantedAd.Status.OPEN:
            open_ads = WantedAd.objects.filter(account=request.user, status=WantedAd.Status.OPEN)
            if self.instance is not None:
                open_ads = open_ads.exclude(pk=self.instance.pk)
            if open_ads.count() >= settings.WANTED_MAX_OPEN:
                raise serializers.ValidationError({
                    'detail': _('You can have %(count)s open wanted ads at a time. Close one first.') % {'count': settings.WANTED_MAX_OPEN},
                })
        return attrs


class WantedReplySerializer(serializers.ModelSerializer):
    seller = serializers.CharField(source='seller.username', read_only=True)
    seller_id = serializers.IntegerField(read_only=True)
    listing_type = serializers.ChoiceField(choices=['live_animal', 'equipment'], write_only=True, required=False)
    listing_id = serializers.IntegerField(write_only=True, required=False)
    listing = serializers.SerializerMethodField()

    class Meta:
        model = WantedReply
        fields = ['id', 'seller', 'seller_id', 'message', 'listing_type', 'listing_id', 'listing', 'created_at']
        read_only_fields = ['id', 'seller', 'seller_id', 'listing', 'created_at']

    def get_listing(self, reply):
        post = reply.post
        if post is None:
            return None
        return {'title': post.title, 'path': listing_path(post), 'image': post.thumbnail or post.image}

    def validate(self, attrs):
        kind, listing_id = attrs.pop('listing_type', None), attrs.pop('listing_id', None)
        if kind and listing_id:
            model = LiveAnimalPost if kind == 'live_animal' else EquipmentPost
            # Only one of the seller's own listings that's still on the marketplace.
            post = model.objects.filter(
                pk=listing_id, account=self.context['request'].user, is_hidden=False,
            ).exclude(status__in=[model.Status.SOLD, model.Status.EXPIRED]).first()
            if post is None:
                raise serializers.ValidationError({'listing_id': [_('Pick one of your own listings that is for sale.')]})
            attrs['live_animal_post' if kind == 'live_animal' else 'equipment_post'] = post
        return attrs
