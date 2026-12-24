"""Following sellers: an alert when someone you follow lists something new."""
from datetime import timedelta

from django.conf import settings
from django.db import IntegrityError, transaction
from django.db.models import Q
from django.db.models.signals import post_save
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework import permissions, status
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response
from rest_framework.views import APIView

from alerts.services import listing_path, notify

from .models import Account, Block, Follow


class FollowSeller(APIView):
    """`/api/v1/sellers/<id>/follow/`: POST to follow, DELETE to stop."""
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request, pk):
        from .views import public_sellers
        seller = get_object_or_404(public_sellers(), pk=pk)
        if seller.pk == request.user.pk:
            return Response({'detail': _("You can't follow yourself.")}, status=status.HTTP_400_BAD_REQUEST)
        if Block.exists_between(seller.pk, request.user.pk):
            return Response({'detail': _("You can't follow this seller.")}, status=status.HTTP_403_FORBIDDEN)
        try:
            with transaction.atomic():
                Follow.objects.create(follower=request.user, seller=seller)
        except IntegrityError:
            pass
        return Response({'following': True, 'follower_count': seller.followers.count()}, status=status.HTTP_201_CREATED)

    def delete(self, request, pk):
        Follow.objects.filter(follower=request.user, seller_id=pk).delete()
        return Response({'following': False, 'follower_count': Follow.objects.filter(seller_id=pk).count()})


class FollowingList(APIView):
    """`/api/v1/account/following/`: the sellers the signed-in user follows."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        follows = Follow.objects.filter(follower=request.user, seller__is_active=True).select_related('seller').order_by('-created_at')
        return Response([{
            'id': follow.seller_id,
            'username': follow.seller.username,
            'display_name': follow.seller.get_display_name(),
            'verified_seller': follow.seller.verified_seller,
            'since': follow.created_at,
        } for follow in follows])


def tell_followers(post):
    """A seller listed something: alert followers who haven't heard from them in FOLLOW_ALERT_HOURS."""
    seller = post.account
    quiet_since = timezone.now() - timedelta(hours=settings.FOLLOW_ALERT_HOURS)
    follows = Follow.objects.filter(seller=seller, follower__is_active=True).filter(
        Q(alerted_at__isnull=True) | Q(alerted_at__lt=quiet_since),
    ).exclude(follower__blocks_made__blocked=seller).select_related('follower')
    follows = list(follows)
    if not follows:
        return
    name, title = seller.get_display_name(), post.title
    notify([follow.follower for follow in follows], lambda: (
        _('%(seller)s listed something new') % {'seller': name},
        title,
    ), link=listing_path(post))
    Follow.objects.filter(pk__in=[follow.pk for follow in follows]).update(alerted_at=timezone.now())


def _published(post):
    if post.is_hidden or not post.account.is_active:
        return False
    if post._meta.model_name != 'liveanimalpost':
        return True
    # Live animals also wait for species review and, for species that need one, a permit check.
    return post.species_id is not None and post.permit_status in ('', 'approved')


def tell_followers_when_published(posts):
    """
    Listings that just went live after waiting (species review, permit check): followers hear about
    them now, since they weren't told at creation. Re-read so a listing hidden meanwhile stays quiet.
    """
    from post.models import LiveAnimalPost
    for post in LiveAnimalPost.objects.filter(pk__in=[post.pk for post in posts]).select_related('account'):
        if _published(post):
            tell_followers(post)


def listing_created(sender, instance, created, raw=False, **kwargs):
    if created and not raw and _published(instance):
        transaction.on_commit(lambda: tell_followers(instance))


def connect():
    from post.models import EquipmentPost, LiveAnimalPost
    for model in (LiveAnimalPost, EquipmentPost):
        post_save.connect(listing_created, sender=model, dispatch_uid=f'follow-alerts-{model.__name__}')
