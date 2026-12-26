from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework import mixins, permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from account.models import Account, Block
from alerts.services import notify
from authentication.permissions import HasVerifiedEmail
from staff.models import Expo

from . import services
from .models import BuyerReview, Deal, ExpoPickup, ListingQuestion, Offer
from .serializers import (
    AnswerSerializer, BuyerReviewSerializer, DealMessageSerializer, DealSerializer, ExpoPickupCreateSerializer,
    ExpoPickupSerializer, HandoverSerializer,
    MeetupSerializer, OfferCreateSerializer, OfferMoveSerializer, OfferSerializer, QuestionSerializer,
    ReserveSerializer, buyer_summary,
)

# Per-user lists are short (a buyer has at most OFFER_MAX_OPEN open offers); this caps the history.
LIST_LIMIT = 100

LINK_RELATED = ['live_animal_post', 'equipment_post', 'clutch_animal']


def _throttled(scope):
    throttle = ScopedRateThrottle()
    throttle.scope = scope
    return throttle


class OfferViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """
    `/api/v1/offers/`: the signed-in account's offers, made and received (`?role=buyer|seller`,
    `?status=pending`). POST makes one; `<id>/accept|decline|counter|withdraw/` answers it. Only the
    buyer and seller can see an offer.
    """
    serializer_class = OfferSerializer
    permission_classes = [permissions.IsAuthenticated, HasVerifiedEmail]
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        queryset = Offer.objects.filter(Q(buyer=user) | Q(seller=user)).select_related(
            'buyer', 'seller', 'deal', 'pickup_expo', *LINK_RELATED,
        )
        role = self.request.query_params.get('role')
        if role == 'buyer':
            queryset = queryset.filter(buyer=user)
        elif role == 'seller':
            queryset = queryset.filter(seller=user)
        state = self.request.query_params.get('status')
        if state in Offer.Status.values:
            queryset = queryset.filter(status=state)
        return queryset

    def get_throttles(self):
        if self.request.method == 'POST':
            return [_throttled('offers')]
        return super().get_throttles()

    def list(self, request, *args, **kwargs):
        services.expire_due()
        queryset = self.filter_queryset(self.get_queryset())[:LIST_LIMIT]
        return Response(self.get_serializer(queryset, many=True).data)

    def create(self, request):
        data = OfferCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        post = services.find_listing(values['listing_type'], values['listing_id'], request.user)
        offer = services.make_offer(
            request.user, post, clutch_animal_id=values.get('clutch_animal'), kind=values['kind'],
            amount=values.get('amount'), swap_description=values['swap_description'], message=values['message'],
            pickup_expo_id=values.get('pickup_expo'),
        )
        return Response(self.get_serializer(offer).data, status=status.HTTP_201_CREATED)

    def _move(self, request, action_name):
        offer = self.get_object()
        data = OfferMoveSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        offer, deal = services.respond(offer, request.user, action_name, amount=data.validated_data.get('amount'),
                                       message=data.validated_data['message'])
        offer = self.get_queryset().get(pk=offer.pk)
        return Response(self.get_serializer(offer).data)

    @action(detail=True, methods=['post'])
    def accept(self, request, pk=None):
        return self._move(request, 'accept')

    @action(detail=True, methods=['post'])
    def decline(self, request, pk=None):
        return self._move(request, 'decline')

    @action(detail=True, methods=['post'])
    def counter(self, request, pk=None):
        return self._move(request, 'counter')

    @action(detail=True, methods=['post'])
    def withdraw(self, request, pk=None):
        return self._move(request, 'withdraw')


class DealViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, viewsets.GenericViewSet):
    """
    `/api/v1/deals/`: the signed-in account's deals (reservations through to after the hand-over).
    POST reserves a listing for someone who sent the seller an inquiry. Only the two sides can see a deal;
    each sees the other's contact details while it's reserved or done.
    """
    serializer_class = DealSerializer
    permission_classes = [permissions.IsAuthenticated, HasVerifiedEmail]
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        queryset = Deal.objects.filter(Q(buyer=user) | Q(seller=user)).select_related(
            'buyer', 'seller', 'meetup_expo', *LINK_RELATED,
        )
        state = self.request.query_params.get('status')
        if state in Deal.Status.values:
            queryset = queryset.filter(status=state)
        return queryset

    def get_throttles(self):
        if self.action == 'messages' and self.request.method == 'POST':
            return [_throttled('deal_messages')]
        return super().get_throttles()

    def list(self, request, *args, **kwargs):
        services.expire_due()
        return Response(self.get_serializer(self.get_queryset()[:LIST_LIMIT], many=True).data)

    def retrieve(self, request, *args, **kwargs):
        services.expire_due()
        return super().retrieve(request, *args, **kwargs)

    def create(self, request):
        data = ReserveSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        inquiry = services.inquiry_for(request.user, data.validated_data['inquiry'])
        deal = services.reserve_for_inquiry(request.user, inquiry, clutch_animal_id=data.validated_data.get('clutch_animal'),
                                            price=data.validated_data.get('price'))
        return Response(self.get_serializer(deal).data, status=status.HTTP_201_CREATED)

    def _done(self, deal):
        return Response(self.get_serializer(self.get_queryset().get(pk=deal.pk)).data)

    @action(detail=False, methods=['get'])
    def summary(self, request):
        """What needs the user's attention, for the badge on "Offers and deals"."""
        services.expire_due()
        user = request.user
        waiting_on_me = Offer.objects.filter(status=Offer.Status.PENDING).filter(
            Q(seller=user, last_by=Offer.Side.BUYER) | Q(buyer=user, last_by=Offer.Side.SELLER),
        ).count()
        reserved = Deal.objects.filter(Q(buyer=user) | Q(seller=user), status=Deal.Status.RESERVED).count()
        return Response({'offers_waiting': waiting_on_me, 'reserved_deals': reserved, 'total': waiting_on_me + reserved})

    @action(detail=True, methods=['post'])
    def extend(self, request, pk=None):
        return self._done(services.extend(self.get_object(), request.user))

    @action(detail=True, methods=['post'])
    def cancel(self, request, pk=None):
        deal = services.cancel(self.get_object(), request.user, request.data.get('cancel_reason'), request.data.get('cancel_note', ''))
        return self._done(deal)

    @action(detail=True, methods=['post'])
    def meetup(self, request, pk=None):
        deal = self.get_object()
        data = MeetupSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        expo_id = data.validated_data.get('meetup_expo')
        expo = None
        if expo_id:
            expo = Expo.objects.filter(pk=expo_id, is_published=True).first()
            if expo is None:
                raise ValidationError({'meetup_expo': [_('Pick an expo from the calendar.')]})
        deal = services.propose_meetup(deal, request.user, place=data.validated_data['meetup_place'],
                                       at=data.validated_data['meetup_at'], expo=expo)
        return self._done(deal)

    @action(detail=True, methods=['post'], url_path='meetup/confirm')
    def meetup_confirm(self, request, pk=None):
        return self._done(services.confirm_meetup(self.get_object(), request.user))

    @action(detail=True, methods=['post'])
    def guarantee(self, request, pk=None):
        deal = services.set_guarantee(self.get_object(), request.user, days=request.data.get('health_guarantee_days'),
                                      terms=request.data.get('guarantee_terms', ''))
        return self._done(deal)

    @action(detail=True, methods=['post'])
    def handover(self, request, pk=None):
        deal = self.get_object()
        data = HandoverSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        deal = services.confirm_handover(deal, request.user, checks=data.validated_data['checks'], note=data.validated_data['note'])
        return self._done(deal)

    @action(detail=True, methods=['patch'], url_path='care-notes')
    def care_notes(self, request, pk=None):
        return self._done(services.update_care_notes(self.get_object(), request.user, request.data.get('care_notes', '')))

    @action(detail=True, methods=['get', 'post'])
    def messages(self, request, pk=None):
        deal = self.get_object()
        if request.method == 'GET':
            return Response(DealMessageSerializer(deal.messages.select_related('author'), many=True, context={'request': request}).data)
        message = services.post_message(deal, request.user, request.data.get('text', ''))
        return Response(DealMessageSerializer(message, context={'request': request}).data, status=status.HTTP_201_CREATED)


class QuestionViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """
    `/api/v1/questions/?listing_type=live_animal&listing_id=7`: public questions on a listing. Everyone
    sees the answered ones; the asker also sees their own waiting ones, and the seller sees every one.
    POST asks (signed in, verified); `<id>/answer/` and `<id>/hide/` are the seller's; DELETE is the
    asker's or the seller's.
    """
    serializer_class = QuestionSerializer
    pagination_class = None

    def get_permissions(self):
        if self.action == 'list':
            return [permissions.AllowAny()]
        return [permissions.IsAuthenticated(), HasVerifiedEmail()]

    def get_throttles(self):
        if self.action == 'create':
            return [_throttled('offers')]
        return super().get_throttles()

    def get_queryset(self):
        user = self.request.user
        queryset = ListingQuestion.objects.select_related('asker', 'live_animal_post', 'equipment_post')
        if self.action != 'list':
            return queryset.filter(Q(asker_id=user.pk) | Q(live_animal_post__account_id=user.pk) | Q(equipment_post__account_id=user.pk))
        if not self.request.query_params.get('listing_type'):
            return queryset.none()
        post = services.find_listing(self.request.query_params.get('listing_type'), self.request.query_params.get('listing_id', ''), user)
        field = 'equipment_post' if post._meta.model_name == 'equipmentpost' else 'live_animal_post'
        queryset = queryset.filter(**{field: post})
        if user.is_authenticated and post.account_id == user.pk:
            return queryset
        public = Q(answered_at__isnull=False, is_hidden=False)
        if user.is_authenticated:
            public |= Q(asker=user, is_hidden=False)
        return queryset.filter(public)

    def perform_create(self, serializer):
        user = self.request.user
        values = serializer.validated_data
        post = services.find_listing(values.pop('listing_type'), values.pop('listing_id'), user)
        if post.account_id == user.pk:
            raise ValidationError({'detail': _("You can't ask a question on your own listing.")})
        if Block.exists_between(post.account_id, user.pk):
            raise PermissionDenied(_("You can't contact this seller."))
        since = timezone.now() - timedelta(days=1)
        if ListingQuestion.objects.filter(asker=user, created_at__gte=since).count() >= settings.LISTING_QUESTIONS_PER_DAY:
            raise ValidationError({'detail': _("You've asked a lot of questions today. Try again tomorrow.")})
        field = 'equipment_post' if post._meta.model_name == 'equipmentpost' else 'live_animal_post'
        question = serializer.save(asker=user, **{field: post})
        seller, name, title, path = post.account, user.username, post.title, services.listing_path_for(post)
        transaction.on_commit(lambda: notify([seller], lambda: (
            _('%(name)s asked a question') % {'name': name}, title,
        ), link=f'{path}#questions'))
        return question

    def _seller_only(self, question):
        if question.post.account_id != self.request.user.pk:
            raise PermissionDenied(_('Only the seller can do this.'))

    @action(detail=True, methods=['post'])
    def answer(self, request, pk=None):
        question = self.get_object()
        self._seller_only(question)
        data = AnswerSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        first_answer = question.answered_at is None
        question.answer, question.answered_at = data.validated_data['answer'].strip(), timezone.now()
        question.save(update_fields=['answer', 'answered_at'])
        if first_answer:
            asker, title, path = question.asker, question.post.title, services.listing_path_for(question.post)
            notify([asker], lambda: (_('The seller answered your question'), title), link=f'{path}#questions')
        return Response(self.get_serializer(question).data)

    @action(detail=True, methods=['post'])
    def hide(self, request, pk=None):
        question = self.get_object()
        self._seller_only(question)
        question.is_hidden = not question.is_hidden if 'hidden' not in request.data else bool(request.data.get('hidden'))
        question.save(update_fields=['is_hidden'])
        return Response(self.get_serializer(question).data)


class BuyerReviewsView(APIView):
    """
    `/api/v1/buyers/<id>/reviews/`: what sellers say about a buyer (public: no contact details).
    POST: a seller who had a deal with the buyer reviews them (or updates their review); DELETE removes it.
    """
    def get_permissions(self):
        if self.request.method == 'GET':
            return [permissions.AllowAny()]
        return [permissions.IsAuthenticated(), HasVerifiedEmail()]

    def get(self, request, pk):
        buyer = get_object_or_404(Account, pk=pk, is_active=True)
        reviews = BuyerReview.objects.filter(buyer=buyer).select_related('seller')[:50]
        data = {
            **buyer_summary(buyer),
            'results': BuyerReviewSerializer(reviews, many=True).data,
            'can_review': request.user.is_authenticated and request.user.pk != buyer.pk and services.has_dealt(request.user, buyer),
        }
        mine = BuyerReview.objects.filter(buyer=buyer, seller_id=request.user.pk).first() if request.user.is_authenticated else None
        data['my_review'] = BuyerReviewSerializer(mine).data if mine else None
        return Response(data)

    def post(self, request, pk):
        buyer = get_object_or_404(Account, pk=pk, is_active=True)
        if buyer.pk == request.user.pk:
            raise ValidationError({'detail': _("You can't review yourself.")})
        if not services.has_dealt(request.user, buyer):
            raise PermissionDenied(_('You can review a buyer after a deal with them.'))
        existing = BuyerReview.objects.filter(buyer=buyer, seller=request.user).first()
        serializer = BuyerReviewSerializer(existing, data=request.data)
        serializer.is_valid(raise_exception=True)
        review = serializer.save(buyer=buyer, seller=request.user)
        return Response(BuyerReviewSerializer(review).data, status=status.HTTP_200_OK if existing else status.HTTP_201_CREATED)

    def delete(self, request, pk):
        deleted, _count = BuyerReview.objects.filter(buyer_id=pk, seller=request.user).delete()
        if not deleted:
            raise ValidationError({'detail': _("You haven't reviewed this buyer.")})
        return Response(status=status.HTTP_204_NO_CONTENT)


class ExpoPickupViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, mixins.DestroyModelMixin, viewsets.GenericViewSet):
    """
    `/api/v1/expo-pickups/`: listings sellers are bringing to upcoming expos (`?expo=<id>`, or
    `?listing_type=&listing_id=` for one listing). A seller adds one of their own listings (POST
    {expo, listing_type, listing_id}) and takes it off again (DELETE).
    """
    serializer_class = ExpoPickupSerializer
    pagination_class = None

    def get_permissions(self):
        if self.action == 'list':
            return [permissions.AllowAny()]
        return [permissions.IsAuthenticated(), HasVerifiedEmail()]

    def get_queryset(self):
        if self.action == 'destroy':
            return ExpoPickup.objects.filter(seller=self.request.user)
        queryset = ExpoPickup.objects.filter(
            expo__in=services.upcoming_expos(), seller__is_active=True,
        ).filter(
            Q(live_animal_post__isnull=False, live_animal_post__is_hidden=False, live_animal_post__species__isnull=False)
            | Q(equipment_post__isnull=False, equipment_post__is_hidden=False)
        ).exclude(
            Q(live_animal_post__status__in=['sold', 'expired']) | Q(equipment_post__status__in=['sold', 'expired'])
        ).select_related('expo', 'seller', 'live_animal_post__species', 'equipment_post')
        params = self.request.query_params
        if params.get('expo', '').isdigit():
            queryset = queryset.filter(expo_id=params['expo'])
        if params.get('listing_id', '').isdigit():
            field = 'equipment_post_id' if params.get('listing_type') == 'equipment' else 'live_animal_post_id'
            queryset = queryset.filter(**{field: params['listing_id']})
        if params.get('mine') == '1' and self.request.user.is_authenticated:
            queryset = queryset.filter(seller=self.request.user)
        return queryset[:300]

    def create(self, request):
        data = ExpoPickupCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        values = data.validated_data
        post = services.find_listing(values['listing_type'], values['listing_id'], request.user)
        if post.account_id != request.user.pk:
            raise PermissionDenied(_('Only the seller can do this.'))
        if post.status in ('sold', 'expired'):
            raise ValidationError({'detail': _('This listing is no longer for sale.')})
        expo = services.upcoming_expos().filter(pk=values['expo']).first()
        if expo is None:
            raise ValidationError({'expo': [_('Pick an upcoming expo from the calendar.')]})
        field = 'equipment_post' if values['listing_type'] == 'equipment' else 'live_animal_post'
        if ExpoPickup.objects.filter(expo=expo, seller=request.user).count() >= settings.EXPO_PICKUP_MAX_PER_EXPO:
            raise ValidationError({'detail': _('You can bring up to %(count)s listings to one expo.') % {'count': settings.EXPO_PICKUP_MAX_PER_EXPO}})
        pickup, _created = ExpoPickup.objects.get_or_create(expo=expo, seller=request.user, **{field: post})
        return Response(self.get_serializer(pickup).data, status=status.HTTP_201_CREATED)
