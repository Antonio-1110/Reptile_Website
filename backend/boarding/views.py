from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from account.models import Block
from alerts.services import notify
from authentication.permissions import HasVerifiedEmail
from common.reports import report_to_staff

from .models import ANIMAL_GROUPS, BoardingOffer, BoardingRequest
from .serializers import BoardingOfferSerializer, BoardingRequestSerializer


class IsSitterOrReadOnly(permissions.BasePermission):
    def has_object_permission(self, request, view, obj):
        return request.method in permissions.SAFE_METHODS or obj.account_id == request.user.id


class BoardingOfferViewSet(viewsets.ModelViewSet):
    """
    `/api/v1/boarding-offers/`: keepers offering to look after reptiles (`?city=`, `?group=snakes`).
    One offer per keeper; only they edit or delete it. `mine/` is the signed-in keeper's own (or null).
    """
    serializer_class = BoardingOfferSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly, HasVerifiedEmail, IsSitterOrReadOnly]

    def get_queryset(self):
        user = self.request.user
        queryset = BoardingOffer.objects.select_related('account').annotate(
            stays=Count('requests', filter=Q(requests__status=BoardingRequest.Status.ACCEPTED)),
        ).order_by('-updated_at', '-id')
        public = Q(is_hidden=False, account__is_active=True)
        if self.action == 'list':
            queryset = queryset.filter(public, is_active=True)
            city = self.request.query_params.get('city')
            if city:
                queryset = queryset.filter(city=city)
            group = self.request.query_params.get('group')
            if group in ANIMAL_GROUPS:
                # JSONField `contains` isn't on SQLite; groups are a short fixed list, so match the text.
                queryset = queryset.filter(animal_groups__icontains=f'"{group}"')
            return queryset
        if user.is_authenticated:
            return queryset.filter(public | Q(account=user))
        return queryset.filter(public)

    def get_throttles(self):
        if self.action == 'report':
            self.throttle_scope = 'report'
            return [ScopedRateThrottle()]
        return super().get_throttles()

    def perform_create(self, serializer):
        serializer.save(account=self.request.user)

    @action(detail=False, methods=['get'], permission_classes=[permissions.IsAuthenticated])
    def mine(self, request):
        offer = self.get_queryset().filter(account=request.user).first()
        return Response(self.get_serializer(offer).data if offer else None)

    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated, HasVerifiedEmail])
    def report(self, request, pk=None):
        offer = self.get_object()
        if offer.account_id == request.user.id:
            raise ValidationError({'detail': _("You can't report your own offer.")})
        report_to_staff(request, offer.account, f'Boarding offer #{offer.pk}')
        return Response({'detail': _("Thanks — we've received your report and our team will look into it.")})


class BoardingRequestViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin, viewsets.GenericViewSet):
    """
    `/api/v1/boarding-requests/`: requests the signed-in keeper sent (as an owner) or received (as a
    sitter). The sitter accepts or declines; the owner can cancel. Accepting swaps contact details.
    """
    serializer_class = BoardingRequestSerializer
    permission_classes = [permissions.IsAuthenticated, HasVerifiedEmail]
    pagination_class = None
    throttle_scope = 'contact'

    def get_queryset(self):
        user = self.request.user
        queryset = BoardingRequest.objects.select_related('offer__account', 'owner').filter(Q(owner=user) | Q(offer__account=user))
        return queryset[:200] if self.action == 'list' else queryset

    def get_throttles(self):
        if self.action == 'create':
            return [ScopedRateThrottle()]
        return super().get_throttles()

    def perform_create(self, serializer):
        offer = serializer.validated_data['offer']
        if Block.exists_between(offer.account_id, self.request.user.id):
            raise PermissionDenied(_("You can't send a request to this sitter."))
        row = serializer.save(owner=self.request.user)
        name = self.request.user.username
        transaction.on_commit(lambda: notify([offer.account], lambda: (
            _('%(name)s asked you to look after their animals') % {'name': name},
            _('%(start)s to %(end)s. Accept or decline on your boarding page.') % {'start': row.start_date, 'end': row.end_date},
        ), link='/boarding?tab=requests', email=True))

    def _answer(self, request, new_status, by_sitter):
        row = self.get_object()
        is_sitter = row.offer.account_id == request.user.id
        if by_sitter != is_sitter:
            raise PermissionDenied(_('Only the sitter can do this.') if by_sitter else _('Only the owner can do this.'))
        allowed = [BoardingRequest.Status.PENDING] + ([BoardingRequest.Status.ACCEPTED] if new_status == BoardingRequest.Status.CANCELLED else [])
        if row.status not in allowed:
            raise ValidationError({'detail': _('This request has already been answered.')})
        row.status, row.responded_at = new_status, timezone.now()
        row.save(update_fields=['status', 'responded_at'])
        other = row.owner if is_sitter else row.offer.account
        name = request.user.username
        texts = {
            BoardingRequest.Status.ACCEPTED: lambda: (_('%(name)s accepted your boarding request') % {'name': name},
                                                      _('You can now see each other\'s contact details.')),
            BoardingRequest.Status.DECLINED: lambda: (_('%(name)s declined your boarding request') % {'name': name}, row.animals),
            BoardingRequest.Status.CANCELLED: lambda: (_('%(name)s cancelled the boarding request') % {'name': name}, row.animals),
        }
        transaction.on_commit(lambda: notify([other], texts[new_status], link='/boarding?tab=requests',
                                             email=new_status == BoardingRequest.Status.ACCEPTED))
        return Response(self.get_serializer(row).data)

    @action(detail=True, methods=['post'])
    def accept(self, request, pk=None):
        return self._answer(request, BoardingRequest.Status.ACCEPTED, by_sitter=True)

    @action(detail=True, methods=['post'])
    def decline(self, request, pk=None):
        return self._answer(request, BoardingRequest.Status.DECLINED, by_sitter=True)

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        return self._answer(request, BoardingRequest.Status.CANCELLED, by_sitter=False)
