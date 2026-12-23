from django.conf import settings
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework import serializers

from account.models import Account
from common.contact_text import NoContactTextMixin

from .models import SavedReply


class SavedReplySerializer(serializers.ModelSerializer):
    class Meta:
        model = SavedReply
        fields = ['id', 'title', 'body', 'position', 'created_at', 'updated_at']
        read_only_fields = ['id', 'created_at', 'updated_at']

    def validate(self, attrs):
        if self.instance is None:
            account = self.context['request'].user
            if SavedReply.objects.filter(account=account).count() >= settings.SAVED_REPLIES_MAX:
                raise serializers.ValidationError({
                    'detail': _('You can keep up to %(count)s saved replies. Delete one to add another.') % {'count': settings.SAVED_REPLIES_MAX},
                })
        return attrs


class AwaySerializer(NoContactTextMixin, serializers.ModelSerializer):
    """Away mode for the signed-in seller. The message shows on their listings, so it can't hold contact details."""
    contact_free_fields = ('away_message',)
    away = serializers.BooleanField(write_only=True)

    class Meta:
        model = Account
        fields = ['away', 'away_until', 'away_message', 'away_since']
        read_only_fields = ['away_since']

    def to_representation(self, instance):
        data = super().to_representation(instance)
        data['away'] = instance.is_away
        return data

    def validate_away_until(self, value):
        if value is not None and value < timezone.localdate():
            raise serializers.ValidationError(_('Choose today or a later date.'))
        if value is not None and (value - timezone.localdate()).days > settings.AWAY_MAX_DAYS:
            raise serializers.ValidationError(_('Away mode can last up to %(days)s days.') % {'days': settings.AWAY_MAX_DAYS})
        return value

    def update(self, instance, validated_data):
        away = validated_data.pop('away')
        if away:
            instance.away_since = instance.away_since if instance.is_away else timezone.now()
            instance.away_until = validated_data.get('away_until', instance.away_until)
            instance.away_message = validated_data.get('away_message', instance.away_message).strip()
        else:
            instance.away_since, instance.away_until, instance.away_message = None, None, ''
        instance.save(update_fields=['away_since', 'away_until', 'away_message'])
        return instance
