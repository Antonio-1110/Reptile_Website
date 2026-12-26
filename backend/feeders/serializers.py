from django.conf import settings
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework import serializers

from alerts.services import listing_path
from common.contact_text import NoContactTextMixin
from post.models import EquipmentPost

from .models import RepeatOrder

# While these, both sides see each other's contact details (they're trading regularly).
CONTACT_STATUSES = (RepeatOrder.Status.ACTIVE, RepeatOrder.Status.PAUSED)


class RepeatOrderSerializer(NoContactTextMixin, serializers.ModelSerializer):
    contact_free_fields = ('quantity', 'note')
    listing = serializers.PrimaryKeyRelatedField(source='equipment_post', queryset=EquipmentPost.objects.all(), write_only=True)
    listing_info = serializers.SerializerMethodField()
    buyer_name = serializers.CharField(source='buyer.username', read_only=True)
    seller_name = serializers.CharField(source='seller.username', read_only=True)
    role = serializers.SerializerMethodField()
    contact = serializers.SerializerMethodField()
    # The buyer's first delivery date; later ones follow every `every_days`.
    next_due = serializers.DateField()

    class Meta:
        model = RepeatOrder
        fields = [
            'id', 'listing', 'listing_info', 'title', 'quantity', 'every_days', 'next_due', 'note', 'status',
            'buyer_name', 'seller_name', 'role', 'contact', 'created_at',
        ]
        read_only_fields = ['id', 'title', 'status', 'buyer_name', 'seller_name', 'role', 'contact', 'created_at']
        extra_kwargs = {'every_days': {'min_value': 7, 'max_value': 60}}

    def _viewer(self):
        return self.context['request'].user

    def get_listing_info(self, order):
        post = order.equipment_post
        if post is None:
            return None
        return {'id': post.pk, 'path': listing_path(post), 'image': post.thumbnail or post.image}

    def get_role(self, order):
        return 'buyer' if order.buyer_id == self._viewer().pk else 'seller'

    def get_contact(self, order):
        if order.status not in CONTACT_STATUSES:
            return None
        other = order.seller if self.get_role(order) == 'buyer' else order.buyer
        return other.contact_details()

    def validate_next_due(self, value):
        if value < timezone.localdate():
            raise serializers.ValidationError(_('Pick a date from today on.'))
        return value

    def validate(self, attrs):
        user = self._viewer()
        post = attrs['equipment_post']
        if post.category != EquipmentPost.CategoryChoices.FEEDERS:
            raise serializers.ValidationError({'listing': [_('Repeat orders are for feeder listings.')]})
        if post.account_id == user.pk:
            raise serializers.ValidationError({'detail': _("You can't order from your own listing.")})
        if post.is_hidden or post.status in (EquipmentPost.Status.SOLD, EquipmentPost.Status.EXPIRED) or not post.account.is_active:
            raise serializers.ValidationError({'detail': _('This listing is no longer for sale.')})
        mine = RepeatOrder.objects.filter(buyer=user, status__in=[RepeatOrder.Status.REQUESTED, *CONTACT_STATUSES])
        if mine.filter(equipment_post=post).exists():
            raise serializers.ValidationError({'detail': _('You already have a repeat order for this listing.')})
        if mine.count() >= settings.REPEAT_ORDER_MAX_OPEN:
            raise serializers.ValidationError({'detail': _('You can have %(count)s repeat orders at a time.') % {'count': settings.REPEAT_ORDER_MAX_OPEN}})
        return attrs
