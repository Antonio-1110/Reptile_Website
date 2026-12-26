from datetime import timedelta

from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.translation import gettext as _, gettext_lazy
from rest_framework import mixins, permissions, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle

from account.models import Block
from alerts.services import notify
from authentication.permissions import HasVerifiedEmail

from .models import RepeatOrder
from .serializers import RepeatOrderSerializer

S = RepeatOrder.Status
# action: (who may, from which statuses, to which status)
MOVES = {
    'accept': ('seller', (S.REQUESTED,), S.ACTIVE),
    'decline': ('seller', (S.REQUESTED,), S.DECLINED),
    'pause': ('either', (S.ACTIVE,), S.PAUSED),
    'resume': ('either', (S.PAUSED,), S.ACTIVE),
    'cancel': ('either', (S.REQUESTED, S.ACTIVE, S.PAUSED), S.CANCELLED),
    'skip': ('either', (S.ACTIVE,), S.ACTIVE),
}

# Lazy, so each alert is written in each language when it's built.
MOVE_TEXTS = {
    'accept': gettext_lazy('%(name)s accepted your repeat order'),
    'decline': gettext_lazy('%(name)s declined your repeat order'),
    'pause': gettext_lazy('%(name)s paused a repeat order'),
    'resume': gettext_lazy('%(name)s restarted a repeat order'),
    'cancel': gettext_lazy('%(name)s cancelled a repeat order'),
    'skip': gettext_lazy('%(name)s skipped the next delivery'),
}


class RepeatOrderViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.CreateModelMixin, viewsets.GenericViewSet):
    """
    `/api/v1/repeat-orders/`: feeder repeat orders the signed-in keeper placed or received. The buyer
    asks (POST {listing, quantity, every_days, next_due}); the seller accepts or declines; either side
    pauses, resumes, skips the next delivery or cancels.
    """
    serializer_class = RepeatOrderSerializer
    permission_classes = [permissions.IsAuthenticated, HasVerifiedEmail]
    pagination_class = None
    throttle_scope = 'offers'

    def get_queryset(self):
        user = self.request.user
        return RepeatOrder.objects.select_related('buyer', 'seller', 'equipment_post').filter(Q(buyer=user) | Q(seller=user))

    def get_throttles(self):
        if self.action == 'create':
            return [ScopedRateThrottle()]
        return super().get_throttles()

    def perform_create(self, serializer):
        post = serializer.validated_data['equipment_post']
        if Block.exists_between(post.account_id, self.request.user.id):
            raise PermissionDenied(_("You can't order from this seller."))
        order = serializer.save(buyer=self.request.user, seller=post.account, title=post.title[:200])
        name, quantity = self.request.user.username, order.quantity
        transaction.on_commit(lambda: notify([order.seller], lambda: (
            _('%(name)s asked for a repeat order') % {'name': name}, quantity,
        ), link='/repeat-orders'))

    def _move(self, request, name):
        who, allowed, target = MOVES[name]
        with transaction.atomic():
            order = self.get_queryset().select_for_update(of=('self',)).get(pk=self.get_object().pk)
            is_seller = order.seller_id == request.user.id
            if who == 'seller' and not is_seller:
                raise PermissionDenied(_('Only the seller can do this.'))
            if order.status not in allowed:
                raise ValidationError({'detail': _("This repeat order can't do that now.")})
            if name == 'skip':
                order.next_due += timedelta(days=order.every_days)
            if name in ('accept', 'resume'):
                # A first date (or a pause) that has passed starts again from today.
                order.next_due = max(order.next_due, timezone.localdate())
            order.status = target
            order.save(update_fields=['status', 'next_due', 'updated_at'])
        other = order.buyer if is_seller else order.seller
        username, title = request.user.username, order.title
        template = MOVE_TEXTS[name]
        transaction.on_commit(lambda: notify([other], lambda: (str(template) % {'name': username}, title), link='/repeat-orders'))
        return Response(self.get_serializer(order).data)

    @action(detail=True, methods=['post'])
    def accept(self, request, pk=None):
        return self._move(request, 'accept')

    @action(detail=True, methods=['post'])
    def decline(self, request, pk=None):
        return self._move(request, 'decline')

    @action(detail=True, methods=['post'])
    def pause(self, request, pk=None):
        return self._move(request, 'pause')

    @action(detail=True, methods=['post'])
    def resume(self, request, pk=None):
        return self._move(request, 'resume')

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        return self._move(request, 'cancel')

    @action(detail=True, methods=['post'])
    def skip(self, request, pk=None):
        return self._move(request, 'skip')
