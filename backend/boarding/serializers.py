from datetime import timedelta

from django.conf import settings
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework import serializers

from common.contact_text import NoContactTextMixin

from .models import ANIMAL_GROUPS, BoardingOffer, BoardingRequest


def _viewer(context):
    request = context.get('request')
    return request.user if request and request.user.is_authenticated else None


class BoardingOfferSerializer(NoContactTextMixin, serializers.ModelSerializer):
    contact_free_fields = ('area', 'price_note', 'description')
    sitter = serializers.CharField(source='account.username', read_only=True)
    sitter_id = serializers.IntegerField(source='account_id', read_only=True)
    animal_groups = serializers.ListField(child=serializers.ChoiceField(choices=ANIMAL_GROUPS), allow_empty=False, max_length=len(ANIMAL_GROUPS))
    is_mine = serializers.SerializerMethodField()
    # Stays the sitter has accepted, which is the closest thing to a track record we have.
    stays = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = BoardingOffer
        fields = [
            'id', 'sitter', 'sitter_id', 'city', 'area', 'animal_groups', 'care_at', 'price_note', 'max_animals',
            'description', 'is_active', 'is_mine', 'stays', 'updated_at',
        ]
        read_only_fields = ['id', 'sitter', 'sitter_id', 'is_mine', 'stays', 'updated_at']
        extra_kwargs = {'max_animals': {'min_value': 1, 'max_value': 50}}

    def get_is_mine(self, offer):
        viewer = _viewer(self.context)
        return bool(viewer and offer.account_id == viewer.pk)

    def validate_animal_groups(self, value):
        return sorted(set(value), key=ANIMAL_GROUPS.index)

    def validate(self, attrs):
        if self.instance is None and BoardingOffer.objects.filter(account=self.context['request'].user).exists():
            raise serializers.ValidationError({'detail': _('You already have a boarding offer. Edit that one instead.')})
        return attrs


class BoardingRequestSerializer(NoContactTextMixin, serializers.ModelSerializer):
    contact_free_fields = ('animals',)
    offer = serializers.PrimaryKeyRelatedField(queryset=BoardingOffer.objects.all())
    sitter = serializers.CharField(source='offer.account.username', read_only=True)
    owner = serializers.CharField(source='owner.username', read_only=True)
    city = serializers.CharField(source='offer.city', read_only=True)
    role = serializers.SerializerMethodField()
    contact = serializers.SerializerMethodField()

    class Meta:
        model = BoardingRequest
        fields = [
            'id', 'offer', 'sitter', 'owner', 'city', 'animals', 'start_date', 'end_date', 'message', 'status',
            'role', 'contact', 'responded_at', 'created_at',
        ]
        read_only_fields = ['id', 'sitter', 'owner', 'city', 'status', 'role', 'contact', 'responded_at', 'created_at']

    def get_role(self, request_row):
        viewer = _viewer(self.context)
        return 'owner' if viewer and request_row.owner_id == viewer.pk else 'sitter'

    def get_contact(self, request_row):
        # Each side sees the other's details once the sitter accepted, never before.
        if request_row.status != BoardingRequest.Status.ACCEPTED:
            return None
        other = request_row.offer.account if self.get_role(request_row) == 'owner' else request_row.owner
        return other.contact_details()

    def validate(self, attrs):
        user = self.context['request'].user
        offer, start, end = attrs['offer'], attrs['start_date'], attrs['end_date']
        if offer.account_id == user.pk:
            raise serializers.ValidationError({'detail': _("You can't send a request to your own offer.")})
        if not offer.is_active or offer.is_hidden or not offer.account.is_active:
            raise serializers.ValidationError({'detail': _("This sitter isn't taking requests right now.")})
        if start < timezone.localdate():
            raise serializers.ValidationError({'start_date': [_('Pick a date from today on.')]})
        if end < start:
            raise serializers.ValidationError({'end_date': [_('The last day must be on or after the first.')]})
        if (end - start) > timedelta(days=settings.BOARDING_MAX_DAYS):
            raise serializers.ValidationError({'end_date': [_('A stay can be at most %(days)s days.') % {'days': settings.BOARDING_MAX_DAYS}]})
        open_requests = BoardingRequest.objects.filter(owner=user, status=BoardingRequest.Status.PENDING)
        if open_requests.filter(offer=offer).exists():
            raise serializers.ValidationError({'detail': _('You already have a request waiting with this sitter.')})
        if open_requests.count() >= settings.BOARDING_MAX_OPEN_REQUESTS:
            raise serializers.ValidationError({'detail': _('You can have %(count)s requests waiting at a time.') % {'count': settings.BOARDING_MAX_OPEN_REQUESTS}})
        return attrs
