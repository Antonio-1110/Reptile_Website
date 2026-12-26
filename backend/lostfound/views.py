from datetime import timedelta

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from account.models import Block
from alerts.services import notify
from authentication.permissions import HasVerifiedEmail
from common.reports import report_to_staff
from post.models import BasePost
from shop.images import ANIMAL_PHOTO_SIZE, store_image

from .models import LostFoundPost, LostFoundReply, LostFoundWatch
from .serializers import LostFoundPostSerializer, LostFoundReplySerializer


class IsPosterOrReadOnly(permissions.BasePermission):
    def has_object_permission(self, request, view, obj):
        return request.method in permissions.SAFE_METHODS or obj.account_id == request.user.id


class LostFoundViewSet(viewsets.ModelViewSet):
    """
    `/api/v1/lost-found/`: lost and found reptiles, newest first (`?kind=lost|found`, `?city=`). The
    list shows open posts from the last LOST_FOUND_LIST_DAYS days. A verified keeper posts; only the
    poster edits, closes or deletes. `replies/`: anyone else answers privately (POST, once); the poster
    reads them (GET) and may swap contact details with one person (`replies/<id>/share/`). `photo/`
    sets (POST, multipart `photo`) or removes (DELETE) the photo.
    """
    serializer_class = LostFoundPostSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly, HasVerifiedEmail, IsPosterOrReadOnly]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ['kind', 'city']
    throttle_scope = 'contact'

    def get_queryset(self):
        user = self.request.user
        queryset = LostFoundPost.objects.select_related('account', 'species').annotate(reply_count=Count('replies')).order_by('-created_at', '-id')
        public = Q(is_hidden=False, account__is_active=True)
        if self.action == 'list':
            since = timezone.now() - timedelta(days=settings.LOST_FOUND_LIST_DAYS)
            return queryset.filter(public, status=LostFoundPost.Status.OPEN, created_at__gte=since)
        if self.action == 'mine':
            return queryset.filter(account=user)
        if user.is_authenticated:
            return queryset.filter(public | Q(account=user))
        return queryset.filter(public)

    def get_serializer_context(self):
        return {**super().get_serializer_context(), 'detail': self.action == 'retrieve'}

    def get_throttles(self):
        if (self.action == 'replies' and self.request.method == 'POST') or self.action == 'create':
            return [ScopedRateThrottle()]
        if self.action == 'report':
            self.throttle_scope = 'report'
            return [ScopedRateThrottle()]
        return super().get_throttles()

    def perform_create(self, serializer):
        post = serializer.save(account=self.request.user)
        transaction.on_commit(lambda: alert_watchers(post))

    @action(detail=False, methods=['get'], permission_classes=[permissions.IsAuthenticated])
    def mine(self, request):
        return Response(self.get_serializer(self.get_queryset(), many=True).data)

    @action(detail=True, methods=['post', 'delete'])
    def photo(self, request, pk=None):
        post = self.get_object()
        if request.method == 'DELETE':
            post.photo = ''
        else:
            upload = request.FILES.get('photo')
            if upload is None:
                raise ValidationError({'photo': [_('Choose a photo.')]})
            post.photo = store_image(upload, f'lost-found/{request.user.pk}', ANIMAL_PHOTO_SIZE, 'photo')
        post.save(update_fields=['photo', 'updated_at'])
        return Response(self.get_serializer(post).data)

    @action(detail=True, methods=['get', 'post'], permission_classes=[permissions.IsAuthenticated, HasVerifiedEmail])
    def replies(self, request, pk=None):
        post = self.get_object()
        if request.method == 'GET':
            if post.account_id != request.user.id:
                raise PermissionDenied(_('Only the person who posted this can read the replies.'))
            replies = post.replies.select_related('account')
            return Response(LostFoundReplySerializer(replies, many=True).data)
        if post.account_id == request.user.id:
            raise ValidationError({'detail': _("You can't reply to your own post.")})
        if post.status != LostFoundPost.Status.OPEN:
            raise ValidationError({'detail': _('This post is closed.')})
        if Block.exists_between(post.account_id, request.user.id):
            raise PermissionDenied(_("You can't reply to this keeper."))
        serializer = LostFoundReplySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                reply = serializer.save(post=post, account=request.user)
        except IntegrityError:
            raise ValidationError({'detail': _('You have already replied to this post.')})
        name, animal = request.user.username, post.animal
        transaction.on_commit(lambda: notify([post.account], lambda: (
            _('%(name)s replied about %(animal)s') % {'name': name, 'animal': animal},
            _('Read the reply and decide whether to swap contact details.'),
        ), link=f'/lost-found/{post.pk}', email=True))
        return Response(LostFoundReplySerializer(reply).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], url_path=r'replies/(?P<reply_id>\d+)/share', url_name='share')
    def share(self, request, pk=None, reply_id=None):
        """The poster swaps contact details with one replier: each then sees the other's."""
        post = self.get_object()
        if post.account_id != request.user.id:
            raise PermissionDenied(_('Only the person who posted this can do this.'))
        reply = get_object_or_404(post.replies.select_related('account'), pk=reply_id)
        if reply.contact_shared_at is None:
            reply.contact_shared_at = timezone.now()
            reply.save(update_fields=['contact_shared_at'])
            name, animal = request.user.username, post.animal
            transaction.on_commit(lambda: notify([reply.account], lambda: (
                _('%(name)s shared their contact details') % {'name': name},
                _('About %(animal)s. Open the post to see how to reach them.') % {'animal': animal},
            ), link=f'/lost-found/{post.pk}', email=True))
        return Response(LostFoundReplySerializer(reply).data)

    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated, HasVerifiedEmail])
    def report(self, request, pk=None):
        post = self.get_object()
        if post.account_id == request.user.id:
            raise ValidationError({'detail': _("You can't report your own post.")})
        report_to_staff(request, post.account, f'Lost and found post #{post.pk}: {post.animal}')
        return Response({'detail': _("Thanks — we've received your report and our team will look into it.")})


def alert_watchers(post):
    """Tell keepers watching the city. Site alerts only: an escaped animal is news, not an emergency email."""
    watchers = LostFoundWatch.objects.filter(city=post.city, account__is_active=True).exclude(account=post.account)
    accounts = [watch.account for watch in watchers.select_related('account')[:settings.LOST_FOUND_MAX_ALERTS]]
    city = post.get_city_display()
    kind, animal = post.kind, post.animal

    def build():
        if kind == LostFoundPost.Kind.LOST:
            title = _('Lost reptile near you: %(animal)s') % {'animal': animal}
        else:
            title = _('Reptile found near you: %(animal)s') % {'animal': animal}
        return title, _('Posted in %(city)s. Keep an eye out and reply if you can help.') % {'city': city}
    notify(accounts, build, link=f'/lost-found/{post.pk}')


class LostFoundWatchView(APIView):
    """`/api/v1/lost-found-watches/`: the cities the signed-in keeper hears about (GET), or a new list (PUT {cities})."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response({'cities': list(request.user.lost_found_watches.order_by('city').values_list('city', flat=True))})

    def put(self, request):
        cities = request.data.get('cities')
        if not isinstance(cities, list) or any(city not in BasePost.Locations.values for city in cities):
            raise ValidationError({'cities': [_('Pick cities from the list.')]})
        cities = set(cities)
        with transaction.atomic():
            request.user.lost_found_watches.exclude(city__in=cities).delete()
            have = set(request.user.lost_found_watches.values_list('city', flat=True))
            LostFoundWatch.objects.bulk_create([LostFoundWatch(account=request.user, city=city) for city in cities - have])
        return self.get(request)
