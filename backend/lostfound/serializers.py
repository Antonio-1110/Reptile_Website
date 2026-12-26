from django.conf import settings
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework import serializers

from common.contact_text import NoContactTextMixin
from post.models import Species
from shop.images import image_url

from .models import LostFoundPost, LostFoundReply


def _viewer(context):
    request = context.get('request')
    return request.user if request and request.user.is_authenticated else None


class LostFoundPostSerializer(NoContactTextMixin, serializers.ModelSerializer):
    contact_free_fields = ('animal', 'description', 'area')
    species = serializers.PrimaryKeyRelatedField(queryset=Species.objects.all(), required=False, allow_null=True)
    species_name = serializers.CharField(source='species.name', read_only=True, default=None)
    # The poster by username only: replying is how anyone reaches them.
    poster = serializers.CharField(source='account.username', read_only=True)
    photo = serializers.SerializerMethodField()
    reply_count = serializers.IntegerField(read_only=True, default=0)
    is_mine = serializers.SerializerMethodField()
    my_reply = serializers.SerializerMethodField()

    class Meta:
        model = LostFoundPost
        fields = [
            'id', 'kind', 'species', 'species_name', 'animal', 'description', 'city', 'area', 'happened_on',
            'photo', 'status', 'poster', 'reply_count', 'is_mine', 'my_reply', 'created_at',
        ]
        read_only_fields = ['id', 'photo', 'poster', 'reply_count', 'is_mine', 'my_reply', 'created_at']

    def get_photo(self, post):
        return image_url(self.context.get('request'), post.photo)

    def get_is_mine(self, post):
        viewer = _viewer(self.context)
        return bool(viewer and post.account_id == viewer.pk)

    def get_my_reply(self, post):
        viewer = _viewer(self.context)
        if not self.context.get('detail') or viewer is None or post.account_id == viewer.pk:
            return None
        reply = post.replies.filter(account=viewer).first()
        if reply is None:
            return None
        return {
            'message': reply.message,
            'created_at': reply.created_at,
            # Only once the poster chose to swap details with this person.
            'contact': post.account.contact_details() if reply.contact_shared_at else None,
        }

    def validate_happened_on(self, value):
        today = timezone.localdate()
        if value > today:
            raise serializers.ValidationError(_("This date can't be in the future."))
        return value

    def validate(self, attrs):
        if self.instance is None or attrs.get('status') == LostFoundPost.Status.OPEN:
            open_posts = LostFoundPost.objects.filter(account=self.context['request'].user, status=LostFoundPost.Status.OPEN)
            if self.instance is not None:
                open_posts = open_posts.exclude(pk=self.instance.pk)
            if open_posts.count() >= settings.LOST_FOUND_MAX_OPEN:
                raise serializers.ValidationError({
                    'detail': _('You can have %(count)s open lost and found posts at a time. Close one first.') % {'count': settings.LOST_FOUND_MAX_OPEN},
                })
        return attrs


class LostFoundReplySerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='account.username', read_only=True)
    contact_shared = serializers.SerializerMethodField()
    contact = serializers.SerializerMethodField()

    class Meta:
        model = LostFoundReply
        fields = ['id', 'username', 'message', 'contact_shared', 'contact', 'created_at']
        read_only_fields = ['id', 'username', 'contact_shared', 'contact', 'created_at']

    def get_contact_shared(self, reply):
        return reply.contact_shared_at is not None

    def get_contact(self, reply):
        # Read by the poster only (the view checks): the replier's details once the poster swapped.
        return reply.account.contact_details() if reply.contact_shared_at else None
