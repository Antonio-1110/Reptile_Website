from django.db import IntegrityError, transaction
from django.db.models import Count, Prefetch, Q
from django.utils import timezone
from django.utils.translation import gettext as _
from django_filters.rest_framework import DjangoFilterBackend
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import NotFound, PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from account.models import Block
from alerts.services import notify
from authentication.permissions import HasVerifiedEmail

from .models import HatchPlan, WaitlistSpot
from .serializers import (
    HatchPlanSerializer, JoinWaitlistSerializer, OfferSpotSerializer, WaitlistSpotSerializer,
)

ACTIVE = ~Q(spots__status=WaitlistSpot.Status.REMOVED)


class IsPlanOwnerOrReadOnly(permissions.BasePermission):
    def has_object_permission(self, request, view, obj):
        return request.method in permissions.SAFE_METHODS or obj.account_id == request.user.id


def _waiting_accounts(plan):
    return [spot.account for spot in plan.spots.filter(status=WaitlistSpot.Status.WAITING).select_related('account')]


def _status_alert(plan, new_status):
    """Tell everyone still waiting that the clutch moved on (or that the list closed)."""
    accounts, title, plan_id = _waiting_accounts(plan), plan.title, plan.pk
    messages = {
        HatchPlan.Status.LAID: lambda: (_('Eggs are in for a hatch waitlist you joined'), title),
        HatchPlan.Status.HATCHED: lambda: (_('A clutch you are waiting for has hatched'), title),
        HatchPlan.Status.CLOSED: lambda: (_('A hatch waitlist you joined has closed'), title),
    }
    if new_status in messages and accounts:
        transaction.on_commit(lambda: notify(accounts, messages[new_status], link=f'/hatches/{plan_id}'))


class HatchPlanViewSet(viewsets.ModelViewSet):
    """
    `/api/v1/hatch-plans/`: breeders' planned pairings that buyers can queue for, newest first
    (`?species=`, `?location=`, `?status=`, `?breeder=`). Anyone may read; a signed-in, verified
    account announces one; only its breeder edits, closes or deletes it. `waitlist/`: buyers join (POST)
    or leave (DELETE); the breeder reads the queue in order (GET). `mine/` and `joined/` are the
    breeder's own plans and the plans the user is queued on.
    """
    serializer_class = HatchPlanSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly, HasVerifiedEmail, IsPlanOwnerOrReadOnly]
    filter_backends = [DjangoFilterBackend]
    filterset_fields = {'species': ['exact'], 'location': ['exact'], 'status': ['exact']}
    throttle_scope = 'contact'  # joining reaches the breeder, like an inquiry

    def get_throttles(self):
        if self.action == 'waitlist' and self.request.method == 'POST':
            return [ScopedRateThrottle()]
        return super().get_throttles()

    def get_queryset(self):
        user = self.request.user
        queryset = HatchPlan.objects.select_related('account', 'species').annotate(
            queue_count=Count('spots', filter=ACTIVE),
        ).order_by('-created_at', '-id')
        if user.is_authenticated:
            queryset = queryset.prefetch_related(Prefetch(
                'spots', queryset=WaitlistSpot.objects.filter(account=user).select_related('live_animal_post'),
                to_attr='viewer_spots',
            ))
        breeder = self.request.query_params.get('breeder')
        if breeder and breeder.isdigit():
            queryset = queryset.filter(account_id=breeder)
        public = Q(is_hidden=False, account__is_active=True)
        if self.action == 'list':
            # Closed lists stay visible on the breeder's profile (`?breeder=`), not on the main list.
            queryset = queryset.filter(public)
            return queryset if breeder else queryset.exclude(status=HatchPlan.Status.CLOSED)
        if self.action == 'mine':
            return queryset.filter(account=user)
        if self.action == 'joined':
            return queryset.filter(public, pk__in=WaitlistSpot.objects.filter(account=user).values('plan'))
        if user.is_authenticated:
            return queryset.filter(public | Q(account=user))
        return queryset.filter(public)

    def perform_create(self, serializer):
        serializer.save(account=self.request.user)

    def perform_update(self, serializer):
        old_status = serializer.instance.status
        plan = serializer.save()
        if plan.status != old_status:
            _status_alert(plan, plan.status)

    def perform_destroy(self, plan):
        _status_alert(plan, HatchPlan.Status.CLOSED)
        plan.delete()

    @action(detail=False, methods=['get'], permission_classes=[permissions.IsAuthenticated])
    def mine(self, request):
        return Response(self.get_serializer(self.get_queryset(), many=True).data)

    @action(detail=False, methods=['get'], permission_classes=[permissions.IsAuthenticated])
    def joined(self, request):
        return Response(self.get_serializer(self.get_queryset(), many=True).data)

    @action(detail=True, methods=['get', 'post', 'delete'], permission_classes=[permissions.IsAuthenticated, HasVerifiedEmail])
    def waitlist(self, request, pk=None):
        plan = self.get_object()
        if request.method == 'GET':
            if plan.account_id != request.user.id:
                raise PermissionDenied(_('Only the breeder can see who is on this waitlist.'))
            spots = list(plan.spots.select_related('account', 'live_animal_post'))
            active = [spot for spot in spots if spot.status != WaitlistSpot.Status.REMOVED]
            positions = {spot.pk: index for index, spot in enumerate(active, start=1)}
            # Everyone in line first, in order; removed buyers at the end.
            ordered = active + [spot for spot in spots if spot.status == WaitlistSpot.Status.REMOVED]
            return Response(WaitlistSpotSerializer(ordered, many=True, context={'positions': positions}).data)
        if plan.account_id == request.user.id:
            raise ValidationError({'detail': _("You can't join your own hatch waitlist.")})
        if request.method == 'DELETE':
            deleted, _rows = plan.spots.filter(account=request.user).exclude(status=WaitlistSpot.Status.REMOVED).delete()
            if not deleted:
                raise NotFound(_("You aren't on this waitlist."))
            return Response(status=status.HTTP_204_NO_CONTENT)
        if Block.exists_between(plan.account_id, request.user.id):
            raise PermissionDenied(_("You can't join this breeder's waitlists."))
        serializer = JoinWaitlistSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            with transaction.atomic():
                # Locked so two buyers can't both take the last spot.
                locked = HatchPlan.objects.select_for_update().get(pk=plan.pk)
                if not locked.is_open:
                    raise ValidationError({'detail': _('This hatch waitlist is closed.')})
                existing = locked.spots.filter(account=request.user).first()
                if existing is not None:
                    if existing.status == WaitlistSpot.Status.REMOVED:
                        raise ValidationError({'detail': _('The breeder took you off this waitlist.')})
                    raise ValidationError({'detail': _('You are already on this waitlist.')})
                taken = locked.spots.exclude(status=WaitlistSpot.Status.REMOVED).count()
                if locked.max_spots and taken >= locked.max_spots:
                    raise ValidationError({'detail': _('This hatch waitlist is full.')})
                WaitlistSpot.objects.create(plan=locked, account=request.user, note=serializer.validated_data['note'])
        except IntegrityError:
            raise ValidationError({'detail': _('You are already on this waitlist.')})
        buyer, title = request.user.username, plan.title
        transaction.on_commit(lambda: notify([plan.account], lambda: (
            _('%(buyer)s joined your hatch waitlist') % {'buyer': buyer}, title,
        ), link=f'/hatches/{plan.pk}'))
        fresh = self.get_queryset().get(pk=plan.pk)
        return Response(self.get_serializer(fresh).data, status=status.HTTP_201_CREATED)


class IsSpotBreeder(permissions.BasePermission):
    def has_object_permission(self, request, view, obj):
        return obj.plan.account_id == request.user.id


class WaitlistSpotViewSet(viewsets.GenericViewSet):
    """
    `/api/v1/waitlist-spots/<id>/offer/` and `remove/`: the breeder offers a hatchling to a buyer in line
    (with a message and, usually, one of their listings) or takes them off the list. Either way the
    buyer gets an alert; no contact details change hands.
    """
    serializer_class = WaitlistSpotSerializer
    permission_classes = [permissions.IsAuthenticated, HasVerifiedEmail, IsSpotBreeder]

    def get_queryset(self):
        # Only spots on the user's own plans exist as far as anyone else is concerned.
        return WaitlistSpot.objects.select_related('plan', 'account', 'live_animal_post').filter(plan__account=self.request.user)

    @action(detail=True, methods=['post'])
    def offer(self, request, pk=None):
        spot = self.get_object()
        if spot.status == WaitlistSpot.Status.REMOVED:
            raise ValidationError({'detail': _('This buyer is no longer on the waitlist.')})
        serializer = OfferSpotSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        spot.status = WaitlistSpot.Status.OFFERED
        spot.offer_message = serializer.validated_data['message']
        spot.live_animal_post = serializer.validated_data.get('listing_id')
        spot.offered_at = timezone.now()
        spot.save(update_fields=['status', 'offer_message', 'live_animal_post', 'offered_at'])
        breeder, title, plan_id = request.user.username, spot.plan.title, spot.plan_id
        # Emailed right away: a hatchling offer goes to the next buyer if this one doesn't answer.
        notify([spot.account], lambda: (
            _('%(breeder)s has a hatchling for you') % {'breeder': breeder}, title,
        ), link=f'/hatches/{plan_id}', email=True)
        return Response(WaitlistSpotSerializer(spot).data)

    @action(detail=True, methods=['post'])
    def remove(self, request, pk=None):
        spot = self.get_object()
        if spot.status != WaitlistSpot.Status.REMOVED:
            spot.status = WaitlistSpot.Status.REMOVED
            spot.save(update_fields=['status'])
            title, plan_id = spot.plan.title, spot.plan_id
            notify([spot.account], lambda: (_('You were taken off a hatch waitlist'), title), link=f'/hatches/{plan_id}')
        return Response(WaitlistSpotSerializer(spot).data)
