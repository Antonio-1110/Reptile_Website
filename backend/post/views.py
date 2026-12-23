import io
import json
import uuid
from datetime import timedelta
from decimal import Decimal, InvalidOperation

from django.shortcuts import render
from django.conf import settings
from django.core.cache import cache
from django.core.files.storage import default_storage
from django.db import transaction
from django.db.models import Count, Exists, F, OuterRef, Subquery
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework.parsers import FormParser, MultiPartParser
from authentication.permissions import HasVerifiedEmail
from common.money import format_money
from account.models import Account, Block
from alerts.services import listing_path, notify
from market import services as market
from .serializer import (
    InquirySerializer, SavedSearchSerializer,
    LiveAnimalPostSerializer, EquipmentPostSerializer, SpeciesSerializer,
    ListingPhotoUploadSerializer,
)
from .filters import EquipmentPostFilter, LiveAnimalPostFilter
from django.db.models import Q
from . import duplicates, expiry, moderation, performance, protected
from . import videos as listing_videos
from . import photos as listing_photos
from . import ranking
from .models import CareSheet, LiveAnimalPost, EquipmentPost, Species, ContactRequest, Favorite, LineChatReveal, Report, SavedSearch
from . import search as listing_search
from rest_framework import viewsets, permissions, filters, status
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView
from django_filters.rest_framework import DjangoFilterBackend

# Create your views here.

class IsPostOwnerOrReadOnly(permissions.BasePermission):
    def has_object_permission(self, request, view, obj):
        if request.method in permissions.SAFE_METHODS:
            return True
        return obj.account == request.user


def notify_price_drop(post, old_price, favorite_field):
    """Alert everyone who saved the listing (except its owner) that its price went down."""
    # The marker lives in the cache: several backend workers need a shared cache for this to be exact.
    if not cache.add(f'price-drop:{favorite_field}:{post.pk}', True, timeout=settings.PRICE_DROP_EMAIL_HOURS * 3600):
        return
    values = {'title': post.title, 'old': format_money(old_price), 'new': format_money(post.price)}
    savers = Account.objects.filter(**{f'favorites__{favorite_field}': post}, is_active=True).exclude(pk=post.account_id).distinct()
    notify(list(savers), lambda: (
        _('Price drop: %(title)s') % values,
        _('A listing you saved, "%(title)s", is now %(new)s (it was %(old)s).') % values,
    ), link=listing_path(post))


def away_message(seller):
    """Why a buyer can't reach a seller who turned on away mode (seller tools)."""
    if seller.away_until:
        return _('This seller is away until %(date)s and not taking inquiries until then.') % {
            'date': seller.away_until.isoformat(),
        }
    return _('This seller is away for now and not taking inquiries.')


class PriceDropMixin:
    """
    Annotates `price_was`: the price before the listing's latest price change, when that change was in
    the last PRICE_DROP_BADGE_DAYS days (from the market app's events). The serializer only shows it
    when it was a cut, so cards and the listing page can say "Price dropped".
    """
    market_listing_type = None

    def get_queryset(self):
        from market.models import ListingEvent
        since = timezone.now() - timedelta(days=settings.PRICE_DROP_BADGE_DAYS)
        latest_change = ListingEvent.objects.filter(
            kind=ListingEvent.Kind.PRICE_CHANGED, listing_type=self.market_listing_type,
            listing_id=OuterRef('pk'), happened_at__gte=since, clutch_animal_id__isnull=True,
        ).order_by('-happened_at', '-id').values('previous_price')[:1]
        return super().get_queryset().annotate(price_was=Subquery(latest_change))


class FavoritesMixin:
    """
    Lets signed-in users save listings: POST/DELETE `<id>/favorite/` and GET `favorites/` (their saved
    listings, newest first). Listing responses carry `is_favorite` for the viewer, and lowering a
    listing's price emails the people who saved it.
    """
    favorite_field = None  # set by subclass to 'live_animal_post' or 'equipment_post'

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if user.is_authenticated:
            queryset = queryset.annotate(is_favorite=Exists(
                Favorite.objects.filter(account=user, **{self.favorite_field: OuterRef('pk')})
            ))
        return queryset

    # Anyone signed in may save any listing, so this skips the owner-only object permission.
    @action(detail=True, methods=['post', 'delete'], permission_classes=[permissions.IsAuthenticated])
    def favorite(self, request, pk=None):
        post = self.get_object()
        lookup = {'account': request.user, self.favorite_field: post}
        if request.method == 'POST':
            Favorite.objects.get_or_create(**lookup)
            return Response({'is_favorite': True})
        Favorite.objects.filter(**lookup).delete()
        return Response({'is_favorite': False})

    @action(detail=False, methods=['get'], permission_classes=[permissions.IsAuthenticated])
    def favorites(self, request):
        queryset = self.get_queryset().filter(favorites__account=request.user).order_by('-favorites__created_at')
        page = self.paginate_queryset(queryset)
        serializer = self.get_serializer(page if page is not None else queryset, many=True)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)

    def perform_update(self, serializer):
        old_price = serializer.instance.price
        post = serializer.save()
        if old_price is not None and post.price is not None and post.price < old_price:
            transaction.on_commit(lambda: notify_price_drop(post, old_price, self.favorite_field))


class ContactSellerMixin:
    """
    Adds a `/contact/` action that passes the requester's contact details on to the seller, who then
    gets in touch. The details reach the seller on their Inquiries page (InquiryViewSet), not by email:
    email costs money per message and the site already shows them. The seller's own details are never revealed here (that would let anyone with an
    account harvest them); they're only shared with a buyer who has paid (see auction.services).
    GET previews exactly what would be sent; POST sends it.
    """
    contact_request_field = None  # set by subclass to 'live_animal_post' or 'equipment_post'
    throttle_scope = None  # set per action (DRF only accepts action options that exist on the class)

    @action(detail=True, methods=['get', 'post'], permission_classes=[permissions.IsAuthenticated, HasVerifiedEmail],
            throttle_classes=[ScopedRateThrottle], throttle_scope='contact')
    def contact(self, request, pk=None):
        post = self.get_object()
        requester = request.user

        if post.account_id == requester.id:
            return Response(
                {'detail': _("You can't contact yourself about your own listing.")},
                status=status.HTTP_400_BAD_REQUEST,
            )

        if post.status == post.Status.SOLD:
            return Response({'detail': _('This listing has been sold.')}, status=status.HTTP_400_BAD_REQUEST)
        if post.status == post.Status.EXPIRED:
            return Response({'detail': _('This listing is no longer on the marketplace.')}, status=status.HTTP_400_BAD_REQUEST)
        if Block.exists_between(post.account_id, requester.id):
            return Response({'detail': _("You can't contact this seller.")}, status=status.HTTP_403_FORBIDDEN)
        if post.account.is_away:
            raise ValidationError({'detail': away_message(post.account)})

        requests = ContactRequest.objects.filter(requester=requester, **{self.contact_request_field: post})
        if request.method == 'GET':
            return Response({'contact': requester.contact_details(), 'already_sent': requests.exists()})

        # One inquiry per buyer and listing, so repeat clicks can't flood the seller's inbox.
        if not requests.exists():
            ContactRequest.objects.create(requester=requester, **{self.contact_request_field: post})

        return Response({
            'detail': _("We've sent your contact details to the seller. They'll get in touch with you."),
            'contact': requester.contact_details(),
        })


class LineChatMixin:
    """
    Adds a `/line-chat/` action: "Message seller on LINE". The seller chose to take LINE messages
    (Account.line_chat_enabled); the buyer gets the seller's LINE link to open the chat themselves.
    A LINE ID is a contact detail, so it never appears in a listing response (only a yes/no,
    PublicSellerSerializer.line_chat), and it's only handed out on POST to a signed-in account with a
    confirmed email, at most `line_chat` throttle times an hour and to
    settings.LINE_CHAT_DAILY_SELLER_LIMIT different sellers a day, which is what keeps scrapers out.
    """
    line_chat_field = None  # set by subclass to 'live_animal_post' or 'equipment_post'
    throttle_scope = None

    @action(detail=True, methods=['post'], url_path='line-chat',
            permission_classes=[permissions.IsAuthenticated, HasVerifiedEmail],
            throttle_classes=[ScopedRateThrottle], throttle_scope='line_chat')
    def line_chat(self, request, pk=None):
        post = self.get_object()
        viewer = request.user
        seller = post.account
        if seller.pk == viewer.pk:
            raise ValidationError({'detail': _("You can't message yourself about your own listing.")})
        if post.status == post.Status.SOLD:
            raise ValidationError({'detail': _('This listing has been sold.')})
        if post.status == post.Status.EXPIRED:
            raise ValidationError({'detail': _('This listing is no longer on the marketplace.')})
        if Block.exists_between(seller.pk, viewer.pk):
            return Response({'detail': _("You can't contact this seller.")}, status=status.HTTP_403_FORBIDDEN)
        if seller.is_away:
            raise ValidationError({'detail': away_message(seller)})
        url = seller.line_chat_url
        if not url:
            raise ValidationError({'detail': _("This seller doesn't take LINE messages. Send them your contact details instead.")})

        since = timezone.now() - timedelta(hours=24)
        recent = LineChatReveal.objects.filter(viewer=viewer, created_at__gte=since)
        if not recent.filter(seller=seller).exists():
            sellers_today = recent.values('seller').distinct().count()
            if sellers_today >= settings.LINE_CHAT_DAILY_SELLER_LIMIT:
                return Response(
                    {'detail': _("You've messaged a lot of sellers today. Please try again tomorrow, or send your contact details instead.")},
                    status=status.HTTP_429_TOO_MANY_REQUESTS,
                )
        LineChatReveal.objects.create(viewer=viewer, seller=seller, **{self.line_chat_field: post})
        return Response({'line_url': url})


class ReportListingMixin:
    """Adds a `/report/` action that flags a listing for manual moderation review."""
    report_request_field = None  # set by subclass to 'live_animal_post' or 'equipment_post'
    throttle_scope = None  # set per action

    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated, HasVerifiedEmail],
            throttle_classes=[ScopedRateThrottle], throttle_scope='report')
    def report(self, request, pk=None):
        post = self.get_object()
        reporter = request.user

        if post.account_id == reporter.id:
            return Response(
                {'detail': _("You can't report your own listing.")},
                status=status.HTTP_400_BAD_REQUEST,
            )

        reason, details = moderation.read_report(request.data)
        already_reported = Report.objects.filter(
            reporter=reporter, **{self.report_request_field: post}
        ).exists()

        if not already_reported:
            Report.objects.create(reporter=reporter, reason=reason, details=details, **{self.report_request_field: post})
            moderation.hide_if_reported_enough(post)

        return Response({
            'detail': _("Thanks — we've received your report and our team will review this listing."),
        })


class HiddenListingsMixin:
    """
    Unpublished listings (hidden by moderation, or waiting on a species review) are invisible (404) to
    everyone but their owner and staff.
    """
    # Which listings the public sees (subclasses may narrow it): not hidden, and not by a suspended account.
    published = Q(is_hidden=False, account__is_active=True)

    def get_queryset(self):
        queryset = super().get_queryset()
        user = self.request.user
        if user.is_authenticated and user.is_staff:
            return queryset
        visible = self.published
        if user.is_authenticated:
            visible |= Q(account=user)
        queryset = queryset.filter(visible)
        if user.is_authenticated and self.action == 'list':
            # Sellers the viewer blocked drop out of their marketplace.
            queryset = queryset.exclude(account__blocks_received__blocker=user)
        return queryset


class ListingPhotosMixin:
    """
    Adds a `/photos/` action that sets a listing's photos: uploads new ones, and keeps, reorders or
    removes existing ones (see ListingPhotoUploadSerializer for the two request forms).
    """

    @action(detail=True, methods=['post'], parser_classes=[MultiPartParser, FormParser])
    def photos(self, request, pk=None):
        post = self.get_object()  # IsPostOwnerOrReadOnly limits this to the listing's owner
        data = {'photos': request.FILES.getlist('photos'), 'cover_index': request.data.get('cover_index', 0)}
        if 'order' in request.data:
            # Multipart can't carry a list of strings cleanly, so `order` arrives as a JSON array.
            try:
                data['order'] = json.loads(request.data['order'])
            except (TypeError, ValueError):
                return Response({'order': [_('Send the photo order as a JSON list.')]}, status=status.HTTP_400_BAD_REQUEST)
        upload = ListingPhotoUploadSerializer(data=data, context={'request': request, 'post': post})
        upload.is_valid(raise_exception=True)
        photos = upload.validated_data['photos']

        # Every photo is cleaned before any is stored, so one that can't be read leaves no stray files.
        cleaned = []
        for photo in photos:
            try:
                cleaned.append(listing_photos.without_metadata(photo))
            except (OSError, ValueError):
                raise ValidationError({'photos': [_('"%(name)s" could not be read as an image.') % {'name': photo.name}]})

        # Photos already on another of the seller's unsold listings mean this is probably a repost.
        hashes = []
        for content, _extension in cleaned:
            try:
                hashes.append(duplicates.photo_hash(io.BytesIO(content.file.getvalue())))
            except (OSError, ValueError):
                hashes.append(None)
        confirmed = str(request.data.get('confirm_not_duplicate', '')).lower() in ('1', 'true', 'yes')
        existing = duplicates.find_photo_duplicate(post.account, [h for h in hashes if h], exclude=post)
        if existing is not None and not confirmed:
            raise duplicates.duplicate_error(existing, 'photos')

        folder = listing_photos.photo_folder(post)
        new_urls = []
        sources = {}
        for content, extension in cleaned:
            # A copy for the card thumbnail: S3 uploads close the file they're given.
            data = io.BytesIO(content.file.getvalue())
            name = default_storage.save(f'{folder}/{uuid.uuid4().hex}{extension}', content)
            new_urls.append(request.build_absolute_uri(default_storage.url(name)))
            sources[new_urls[-1]] = data

        prefix = ListingPhotoUploadSerializer.NEW_PREFIX
        ordered = [
            new_urls[int(entry[len(prefix):])] if entry.startswith(prefix) else entry
            for entry in upload.validated_data['order']
        ]
        previous_urls = set(post.gallery or []) | ({post.image} if post.image else set())
        post.image = ordered[0] if ordered else ''
        post.gallery = ordered
        known = {**(post.photo_hashes or {}), **{url: h for url, h in zip(new_urls, hashes) if h}}
        post.photo_hashes = {url: known[url] for url in ordered if url in known}
        if existing is not None:
            post.duplicate_confirmed = True
        stale_thumbnail = listing_photos.refresh_thumbnail(
            post, lambda name: request.build_absolute_uri(default_storage.url(name)), sources,
        )
        post.save(update_fields=['image', 'gallery', 'thumbnail', 'photo_hashes', 'duplicate_confirmed', 'updated_at'])
        if stale_thumbnail:
            default_storage.delete(stale_thumbnail)
        self._delete_uploaded_photos(request, previous_urls - set(ordered))

        return Response(self.get_serializer(post).data)

    @staticmethod
    def _delete_uploaded_photos(request, urls):
        # Only remove files this app stored; seeded or external URLs are left alone.
        media_prefix = request.build_absolute_uri(settings.MEDIA_URL)
        for url in urls:
            if url.startswith(media_prefix):
                default_storage.delete(url[len(media_prefix):])


class ListingVideoMixin:
    """
    Adds `/video/`: POST a short clip (multipart field `video`) to a listing, replacing any it had, or
    DELETE it. Only the owner may (IsPostOwnerOrReadOnly); the file is checked and stripped of its
    location metadata first (post/videos.py).
    """

    @action(detail=True, methods=['post', 'delete'], parser_classes=[MultiPartParser, FormParser])
    def video(self, request, pk=None):
        post = self.get_object()
        if post.account_id != request.user.id:
            raise PermissionDenied(_('Only the seller can do this.'))
        previous = post.video
        if request.method == 'DELETE':
            post.video, post.video_seconds = '', None
        else:
            upload = request.FILES.get('video')
            if upload is None:
                raise ValidationError({'video': [_('Choose a video to upload.')]})
            max_mb = settings.LISTING_VIDEO_MAX_MB
            if upload.size > max_mb * 1024 * 1024:
                raise ValidationError({'video': [_('Videos can be up to %(size)s MB.') % {'size': max_mb}]})
            data = upload.read()
            try:
                seconds, extension = listing_videos.inspect(data)
                data = listing_videos.without_metadata(data)
            except listing_videos.VideoError:
                raise ValidationError({'video': [_('Upload an MP4 or MOV video, as phones record them.')]})
            max_seconds = settings.LISTING_VIDEO_MAX_SECONDS
            if seconds > max_seconds + 0.5:
                raise ValidationError({'video': [_('Videos can be up to %(seconds)s seconds long.') % {'seconds': max_seconds}]})
            from django.core.files.base import ContentFile
            name = default_storage.save(f'{listing_photos.photo_folder(post)}/video-{uuid.uuid4().hex}{extension}', ContentFile(data))
            post.video = request.build_absolute_uri(default_storage.url(name))
            post.video_seconds = round(seconds, 1)
        post.save(update_fields=['video', 'video_seconds', 'updated_at'])
        if previous and previous != post.video:
            ListingPhotosMixin._delete_uploaded_photos(request, [previous])
        return Response(self.get_serializer(post).data)


class SharePhotoMixin:
    """
    `/share-photo/`: the listing's cover photo as a JPEG at most 1080 px wide, for the share image the
    browser draws (photo, morph, price and a QR code). Served from here because a canvas can only read
    the pixels of an image from a server that allows it, and the photo bucket doesn't need to. Only
    photos stored by this app are read: anything else would let a request make the server fetch any URL.
    """

    @action(detail=True, methods=['get'], url_path='share-photo', permission_classes=[permissions.AllowAny])
    def share_photo(self, request, pk=None):
        from django.http import HttpResponse, Http404
        from PIL import Image, ImageOps
        post = self.get_object()
        name = listing_photos.stored_name(post.image)
        if not name:
            # No photo of ours (none, or a linked one the browser loads itself): a plain square, so the
            # share image still has its layout.
            buffer = io.BytesIO()
            Image.new('RGB', (1080, 1080), (231, 229, 228)).save(buffer, 'JPEG', quality=80)
            return HttpResponse(buffer.getvalue(), content_type='image/jpeg')
        try:
            with default_storage.open(name) as stored, Image.open(stored) as image:
                image = ImageOps.exif_transpose(image).convert('RGB')
                image.thumbnail((1080, 1080))
                buffer = io.BytesIO()
                image.save(buffer, 'JPEG', quality=85)
        except (OSError, ValueError, FileNotFoundError):
            raise Http404
        response = HttpResponse(buffer.getvalue(), content_type='image/jpeg')
        response['Cache-Control'] = 'public, max-age=3600'
        return response


class MarketStatsMixin:
    """
    Feeds market statistics (the `market` app): opening a listing counts a view, and page 1 of a
    marketplace search notes what was searched for. Both are best effort and never fail the request.
    """
    market_listing_type = None  # set by subclass to 'live_animal' or 'equipment'

    def retrieve(self, request, *args, **kwargs):
        instance = self.get_object()
        response = Response(self.get_serializer(instance).data)
        market.record_view(request, instance)
        return response

    def list(self, request, *args, **kwargs):
        response = super().list(request, *args, **kwargs)
        if response.status_code == 200 and isinstance(response.data, dict):
            market.record_search(request, self.market_listing_type, response.data.get('count'))
        return response


class ListingFacetsMixin:
    """
    `/facets/`: how many listings each filter option would show for the current search and filters,
    so the sidebar can show counts and grey out empty options. Each facet is counted with its own
    filter left out (picking 臺北市 still shows how many are in 新北市), as shops usually do.
    """
    # facet name -> (field to group by, query params that filter on it)
    facet_fields = {}
    PRICE_BANDS = [(None, 1000), (1000, 3000), (3000, 10000), (10000, 30000), (30000, None)]

    def _facet_queryset(self, request, dropped):
        params = request.query_params.copy()
        for key in [*dropped, 'page', 'ordering']:
            params.pop(key, None)
        queryset = self.get_queryset().filter(self.published)
        queryset = self.filterset_class(data=params, queryset=queryset, request=request).qs
        queryset = listing_search.apply(queryset, params.get('search', ''))
        if 'status' not in params:
            queryset = queryset.exclude(status__in=[queryset.model.Status.SOLD, queryset.model.Status.EXPIRED])
        return queryset

    @action(detail=False, methods=['get'], permission_classes=[permissions.AllowAny])
    def facets(self, request):
        result = {}
        for name, (field, params) in self.facet_fields.items():
            rows = self._facet_queryset(request, params).order_by().values(field).annotate(count=Count('pk', distinct=True))
            result[name] = {str(row[field]): row['count'] for row in rows if row[field] is not None}
        priced = self._facet_queryset(request, ['price_min', 'price_max'])
        bands = {}
        for low, high in self.PRICE_BANDS:
            condition = Q()
            if low is not None:
                condition &= Q(price__gte=low)
            if high is not None:
                condition &= Q(price__lt=high)
            bands[f'{low or ""}-{high or ""}'] = Count('pk', filter=condition, distinct=True)
        result['price'] = priced.order_by().aggregate(**bands)
        result['total'] = self._facet_queryset(request, []).order_by().count()
        return Response(result)


class HideSoldListingsMixin:
    """The marketplace list leaves sold listings out unless `?status=` asks for them."""

    def filter_queryset(self, queryset):
        queryset = super().filter_queryset(queryset)
        if self.action == 'list' and 'status' not in self.request.query_params:
            queryset = queryset.exclude(status__in=[queryset.model.Status.SOLD, queryset.model.Status.EXPIRED])
        return queryset


class ListingSearchFilter(filters.BaseFilterBackend):
    """`?search=` through the listing search documents (post/search.py), ranked on Postgres."""
    search_param = 'search'

    def filter_queryset(self, request, queryset, view):
        return listing_search.apply(queryset, request.query_params.get(self.search_param, ''))


class ListingOrderingFilter(filters.OrderingFilter):
    """
    `?ordering=recommended` ranks by listing quality as well as age (post/ranking.py), and
    `?ordering=relevance` ("Best match") puts the best text matches first, then the recommended order;
    it's also the default while there is a search term. Other orderings put empty values last:
    Postgres sorts NULL first when descending, which would open "price, high to low" with listings
    that have no price.
    """
    RECOMMENDED = 'recommended'
    RELEVANCE = 'relevance'

    def filter_queryset(self, request, queryset, view):
        requested = request.query_params.get(self.ordering_param)
        searching = bool(listing_search.query_terms(request.query_params.get('search', '')))
        if requested == self.RELEVANCE or (searching and not requested):
            if not searching:
                return ranking.recommended(queryset)
            return ranking.recommended(queryset).order_by('-search_rank', '-ranked_at', '-id')
        if requested == self.RECOMMENDED:
            return ranking.recommended(queryset)
        ordering = self.get_ordering(request, queryset, view)
        if not ordering:
            return queryset
        return queryset.order_by(*(
            F(field[1:]).desc(nulls_last=True) if field.startswith('-') else F(field).asc(nulls_last=True)
            for field in ordering
        ))


class CompactListingsMixin:
    """Lists of listings get the card-sized representation (CompactListMixin in post/serializer.py)."""
    COMPACT_ACTIONS = {'list', 'mine', 'favorites', 'similar'}

    def get_serializer_context(self):
        return {**super().get_serializer_context(), 'compact': self.action in self.COMPACT_ACTIONS}


class SimilarListingsMixin:
    """Adds a public `/similar/` action: a few published listings like this one (post/ranking.py)."""

    @action(detail=True, methods=['get'], permission_classes=[permissions.AllowAny])
    def similar(self, request, pk=None):
        post = self.get_object()
        # get_queryset also shows staff and owners their unpublished listings; suggestions never do.
        listings = ranking.similar_listings(post, self.get_queryset().filter(self.published))
        return Response(self.get_serializer(listings, many=True).data)


class OwnListingsMixin:
    """Adds a `/mine/` action so sellers can list and manage their own listings, plus renewing, the sale
    price of a listing they sold, and how each of their listings is doing."""

    @action(detail=True, methods=['post'], permission_classes=[permissions.IsAuthenticated, IsPostOwnerOrReadOnly])
    def renew(self, request, pk=None):
        post = self.get_object()
        if post.account_id != request.user.id:
            raise PermissionDenied(_('Only the seller can do this.'))
        expiry.renew(post)
        return Response(self.get_serializer(post).data)

    @action(detail=True, methods=['post'], url_path='sale-price', permission_classes=[permissions.IsAuthenticated, IsPostOwnerOrReadOnly])
    def sale_price(self, request, pk=None):
        """What a sold listing went for: optional, kept only for anonymous market statistics."""
        post = self.get_object()
        if post.account_id != request.user.id:
            raise PermissionDenied(_('Only the seller can do this.'))
        if post.status != post.Status.SOLD:
            raise ValidationError({'detail': _('Mark the listing as sold first.')})
        try:
            amount = Decimal(str(request.data.get('amount', '')))
        except (InvalidOperation, ValueError):
            amount = None
        if amount is None or not amount.is_finite() or amount <= 0 or amount >= Decimal('100000000'):
            raise ValidationError({'amount': [_('Enter the price it sold for.')]})
        market.record_sale_price(post, amount.quantize(Decimal('0.01')))
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=False, methods=['get'], url_path='mine/performance', permission_classes=[permissions.IsAuthenticated])
    def performance(self, request):
        """Views (last 30 days), saves and inquiries for each of the seller's listings (#58)."""
        return Response(performance.for_seller(self.get_queryset().model, request.user))

    @action(detail=False, methods=['get'], permission_classes=[permissions.IsAuthenticated])
    def mine(self, request):
        queryset = self.filter_queryset(self.get_queryset().filter(account=request.user))
        page = self.paginate_queryset(queryset)
        serializer = self.get_serializer(page if page is not None else queryset, many=True)
        if page is not None:
            return self.get_paginated_response(serializer.data)
        return Response(serializer.data)

class SpeciesViewSet(viewsets.ReadOnlyModelViewSet):
    """List all available species, each with how many public listings it has for sale."""
    # Protected and banned species can't be listed (post/protected.py), so they aren't offered at all.
    queryset = Species.objects.exclude(trade_rule=Species.TradeRule.PROHIBITED).prefetch_related('aliases').annotate(
        listing_count=Count('live_posts', filter=Q(
            live_posts__is_hidden=False, live_posts__account__is_active=True, live_posts__status=LiveAnimalPost.Status.AVAILABLE,
            live_posts__permit_status__in=['', 'approved'],
        ), distinct=True),
        has_care_sheet=Exists(CareSheet.objects.filter(species=OuterRef('pk'), is_published=True)),
    ).order_by('name')  # Meta.ordering is dropped from GROUP BY queries, and pages need a stable order
    serializer_class = SpeciesSerializer
    permission_classes = [permissions.AllowAny]

    @action(detail=True, methods=['get'])
    def care(self, request, pk=None):
        """The species' published care sheet in both languages (the page picks one), or 404."""
        species = self.get_object()
        sheet = CareSheet.objects.filter(species=species, is_published=True).first()
        if sheet is None:
            return Response({'detail': _('There is no care sheet for this species yet.')}, status=status.HTTP_404_NOT_FOUND)
        data = {field: {'en': getattr(sheet, f'{field}_en'), 'zh': getattr(sheet, f'{field}_zh')} for field in CareSheet.TEXT_FIELDS}
        return Response({'species': species.pk, 'species_name': species.name, 'written_by': sheet.written_by,
                         'updated_at': sheet.updated_at, **data})


class LiveAnimalViewSet(PriceDropMixin, ListingFacetsMixin, MarketStatsMixin, HiddenListingsMixin, HideSoldListingsMixin, FavoritesMixin, ContactSellerMixin, LineChatMixin, ReportListingMixin, OwnListingsMixin, ListingPhotosMixin, ListingVideoMixin, SharePhotoMixin, SimilarListingsMixin, CompactListingsMixin, viewsets.ModelViewSet):
    queryset = LiveAnimalPost.objects.select_related('account', 'species', 'species_request').prefetch_related('clutch_animals')
    serializer_class = LiveAnimalPostSerializer
    published = LiveAnimalPost.PUBLISHED
    permission_classes = [permissions.IsAuthenticatedOrReadOnly, HasVerifiedEmail, IsPostOwnerOrReadOnly]
    filter_backends = [DjangoFilterBackend, ListingSearchFilter, ListingOrderingFilter]
    filterset_class = LiveAnimalPostFilter
    ordering_fields = ['price', 'created_at', 'age_years', 'weight_grams', 'size_cm', 'id']
    ordering = ['-created_at', '-id']
    contact_request_field = 'live_animal_post'
    market_listing_type = 'live_animal'
    facet_fields = {
        'species': ('species__name', ['species', 'species_name']),
        'location': ('location', ['location', 'location_exclude']),
        'sex': ('sex', ['sex']),
        'life_stage': ('life_stage', ['life_stage', 'life_stage_exclude']),
    }
    line_chat_field = 'live_animal_post'
    favorite_field = 'live_animal_post'
    report_request_field = 'live_animal_post'
    
    def perform_create(self, serializer):
        serializer.save(account=self.request.user)


class EquipmentViewSet(PriceDropMixin, ListingFacetsMixin, MarketStatsMixin, HiddenListingsMixin, HideSoldListingsMixin, FavoritesMixin, ContactSellerMixin, LineChatMixin, ReportListingMixin, OwnListingsMixin, ListingPhotosMixin, ListingVideoMixin, SharePhotoMixin, SimilarListingsMixin, CompactListingsMixin, viewsets.ModelViewSet):
    queryset = EquipmentPost.objects.select_related('account').all()
    serializer_class = EquipmentPostSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly, HasVerifiedEmail, IsPostOwnerOrReadOnly]
    filter_backends = [DjangoFilterBackend, ListingSearchFilter, ListingOrderingFilter]
    filterset_class = EquipmentPostFilter
    ordering_fields = ['price', 'created_at', 'id']
    ordering = ['-created_at', '-id']
    contact_request_field = 'equipment_post'
    market_listing_type = 'equipment'
    facet_fields = {
        'location': ('location', ['location', 'location_exclude']),
        'category': ('category', ['category', 'category_exclude']),
        'condition': ('condition', ['condition']),
    }
    line_chat_field = 'equipment_post'
    favorite_field = 'equipment_post'
    report_request_field = 'equipment_post'
    
    def perform_create(self, serializer):
        serializer.save(account=self.request.user)

class SavedSearchViewSet(viewsets.ModelViewSet):
    """
    The signed-in user's saved marketplace searches (list, save, rename, delete). Each is emailed about
    when new listings match it (manage.py send_search_alerts).
    """
    serializer_class = SavedSearchSerializer
    permission_classes = [permissions.IsAuthenticated]
    http_method_names = ['get', 'post', 'patch', 'delete']

    def get_queryset(self):
        return SavedSearch.objects.filter(account=self.request.user)

    def perform_create(self, serializer):
        # Alerts cover listings posted from now on, not everything that already matches.
        serializer.save(account=self.request.user, last_alerted_at=timezone.now())


class InquiryViewSet(viewsets.ReadOnlyModelViewSet):
    """
    Contact requests the signed-in user sent (as buyer) or received (as seller), newest first;
    `?role=buyer|seller` narrows to one side. The seller marks one replied with POST `<id>/replied/`,
    which the buyer sees on their own Inquiries page. `waiting/` counts received inquiries not yet
    marked replied, for the badge in the account menu.
    """
    serializer_class = InquirySerializer
    permission_classes = [permissions.IsAuthenticated]

    def get_queryset(self):
        user = self.request.user
        received = Q(live_animal_post__account=user) | Q(equipment_post__account=user)
        role = self.request.query_params.get('role')
        scope = {'buyer': Q(requester=user), 'seller': received}.get(role, Q(requester=user) | received)
        return (
            ContactRequest.objects.filter(scope)
            .select_related('requester', 'live_animal_post__account', 'equipment_post__account')
            .order_by('-created_at', '-id')
        )

    @action(detail=True, methods=['post'])
    def replied(self, request, pk=None):
        inquiry = self.get_object()
        if inquiry.post.account_id != request.user.id:
            return Response(
                {'detail': _('Only the seller can mark an inquiry as replied.')},
                status=status.HTTP_403_FORBIDDEN,
            )
        # The first time counts: repeat clicks keep the original date.
        if inquiry.replied_at is None:
            inquiry.replied_at = timezone.now()
            inquiry.save(update_fields=['replied_at'])
        return Response(self.get_serializer(inquiry).data)

    @action(detail=False, methods=['get'])
    def waiting(self, request):
        user = request.user
        received = Q(live_animal_post__account=user) | Q(equipment_post__account=user)
        return Response({'count': ContactRequest.objects.filter(received, replied_at__isnull=True).count()})


class SearchSuggestionsView(APIView):
    """`GET /api/v1/posts/search-suggestions/?q=`: species and genes for the search box (post/search.py)."""
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'search_suggest'

    def get(self, request):
        return Response(listing_search.suggestions(request.query_params.get('q', '')[:100]))
