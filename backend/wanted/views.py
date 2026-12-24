from datetime import timedelta

from django.conf import settings
from django.db import IntegrityError, transaction
from django.utils import timezone
from django.db.models import Count, Exists, OuterRef, Q
from django.utils.translation import gettext as _
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from account.models import Block
from alerts.services import notify
from authentication.permissions import HasVerifiedEmail
from post import moderation
from post.models import Report

from .models import WantedAd, WantedReply
from .serializers import WantedAdSerializer, WantedReplySerializer


class IsAdOwnerOrReadOnly(permissions.BasePermission):
    def has_object_permission(self, request, view, obj):
        return request.method in permissions.SAFE_METHODS or obj.account_id == request.user.id


class WantedAdViewSet(viewsets.ModelViewSet):
    """
    `/api/v1/wanted/`: open wanted ads, newest first (`?species=`, `?location=`). Anyone may read; a
    signed-in, verified buyer posts one; only its owner edits, closes or deletes it. `replies/`: a
    seller answers (POST, once per ad) and the buyer reads the answers (GET, owner only).
    """
    serializer_class = WantedAdSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly, HasVerifiedEmail, IsAdOwnerOrReadOnly]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = ['species', 'location']

    def get_queryset(self):
        user = self.request.user
        queryset = WantedAd.objects.select_related('account', 'species').annotate(
            reply_count=Count('replies'),
            viewer_replied=Exists(WantedReply.objects.filter(ad=OuterRef('pk'), seller_id=user.pk or 0)),
        ).order_by('-created_at', '-id')
        public = Q(is_hidden=False, account__is_active=True)
        if self.action == 'list':
            # An ad nobody has touched for WANTED_LIST_DAYS is probably settled; the buyer can reopen it
            # (any edit) to bring it back.
            fresh = timezone.now() - timedelta(days=settings.WANTED_LIST_DAYS)
            return queryset.filter(public, status=WantedAd.Status.OPEN, updated_at__gte=fresh)
        if self.action == 'mine':
            return queryset.filter(account=user)
        if user.is_authenticated:
            return queryset.filter(public | Q(account=user))
        return queryset.filter(public)

    throttle_scope = 'contact'  # replying reaches another person, like an inquiry

    def get_throttles(self):
        if self.action == 'replies' and self.request.method == 'POST':
            return [ScopedRateThrottle()]
        if self.action == 'report':
            self.throttle_scope = 'report'
            return [ScopedRateThrottle()]
        return super().get_throttles()

    def perform_create(self, serializer):
        serializer.save(account=self.request.user)

    @action(detail=False, methods=['get'], permission_classes=[permissions.IsAuthenticated])
    def mine(self, request):
        return Response(self.get_serializer(self.get_queryset(), many=True).data)

    @action(detail=True, methods=['get', 'post'], permission_classes=[permissions.IsAuthenticated, HasVerifiedEmail])
    def replies(self, request, pk=None):
        ad = self.get_object()
        if request.method == 'GET':
            if ad.account_id != request.user.id:
                raise PermissionDenied(_('Only the buyer who posted this can read the replies.'))
            replies = ad.replies.select_related('seller', 'live_animal_post', 'equipment_post')
            return Response(WantedReplySerializer(replies, many=True, context={'request': request}).data)
        if ad.account_id == request.user.id:
            raise ValidationError({'detail': _("You can't reply to your own wanted ad.")})
        if ad.status != WantedAd.Status.OPEN:
            raise ValidationError({'detail': _('This wanted ad is closed.')})
        if Block.exists_between(ad.account_id, request.user.id):
            raise PermissionDenied(_("You can't reply to this buyer."))
        serializer = WantedReplySerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                reply = serializer.save(ad=ad, seller=request.user)
        except IntegrityError:
            raise ValidationError({'detail': _('You have already replied to this wanted ad.')})
        seller_name, title = request.user.username, ad.title
        transaction.on_commit(lambda: notify([ad.account], lambda: (
            _('%(seller)s replied to your wanted ad') % {'seller': seller_name},
            title,
        ), link=f'/wanted/{ad.pk}'))
        return Response(WantedReplySerializer(reply, context={'request': request}).data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated, HasVerifiedEmail])
    def report(self, request, pk=None):
        """Flag a wanted ad for staff (same reasons as a listing); enough reporters hide it until reviewed."""
        ad = self.get_object()
        if ad.account_id == request.user.id:
            raise ValidationError({'detail': _("You can't report your own wanted ad.")})
        reason, details = moderation.read_report(request.data)
        if not Report.objects.filter(reporter=request.user, wanted_ad=ad, status=Report.Status.PENDING).exists():
            Report.objects.create(reporter=request.user, wanted_ad=ad, reason=reason, details=details)
            moderation.hide_wanted_if_reported_enough(ad)
        return Response({'detail': _("Thanks — we've received your report and our team will look into it.")})
