from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Max
from django.http import Http404
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework import permissions, status
from rest_framework.exceptions import ValidationError
from rest_framework.generics import RetrieveAPIView
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.views import APIView

from account.models import UsernameChange
from account.serializers import SellerProfileSerializer
from account.views import public_sellers

from .images import ANIMAL_PHOTO_SIZE, BANNER_SIZE, shop_folder, store_image
from .models import BreedingAnimal, Shop
from .serializers import BreedingAnimalSerializer, ShopSerializer
from .signals import delete_stored


class SellerByUsername(RetrieveAPIView):
    """
    A seller's public page found by username, for short links like reptilian.app/@name. A name the seller
    gave up in the last USERNAME_CHANGE_DAYS days (while nobody else may take it) still finds them, so
    links already shared keep working for a while; the response carries the current `username`, and the
    frontend moves to it.
    """
    serializer_class = SellerProfileSerializer
    permission_classes = [permissions.AllowAny]

    def get_object(self):
        name = self.kwargs['username']
        sellers = public_sellers()
        seller = sellers.filter(username__iexact=name).first()
        if seller is None and settings.USERNAME_CHANGE_DAYS:
            since = timezone.now() - timedelta(days=settings.USERNAME_CHANGE_DAYS)
            change = UsernameChange.objects.filter(old_username__iexact=name, changed_at__gte=since).order_by('-changed_at').first()
            if change is not None:
                seller = sellers.filter(pk=change.account_id).first()
        if seller is None:
            raise Http404
        return seller


def own_shop(account):
    shop, _created = Shop.objects.get_or_create(account=account)
    return shop


class OwnShop(APIView):
    """GET or PATCH the signed-in user's shop page settings ({story})."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(ShopSerializer(own_shop(request.user), context={'request': request}).data)

    def patch(self, request):
        serializer = ShopSerializer(own_shop(request.user), data=request.data, partial=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)


class ShopBanner(APIView):
    """POST a multipart `banner` image to set the shop banner; DELETE removes it."""
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request):
        upload = request.FILES.get('banner')
        if upload is None:
            raise ValidationError({'banner': [_('Choose an image.')]})
        name = store_image(upload, shop_folder(request.user), BANNER_SIZE, 'banner')
        shop = own_shop(request.user)
        old = shop.banner
        shop.banner = name
        shop.save(update_fields=['banner', 'updated_at'])
        delete_stored(old)
        return Response(ShopSerializer(shop, context={'request': request}).data)

    def delete(self, request):
        shop = own_shop(request.user)
        old = shop.banner
        shop.banner = ''
        shop.save(update_fields=['banner', 'updated_at'])
        delete_stored(old)
        return Response(ShopSerializer(shop, context={'request': request}).data)


class AnimalPhotoMixin:
    def save_photo(self, request, animal):
        """Stores an uploaded `photo`, or drops the photo when `remove_photo` is sent."""
        upload = request.FILES.get('photo')
        remove = str(request.data.get('remove_photo', '')).lower() in ('1', 'true', 'yes')
        if upload is None and not remove:
            return
        old = animal.photo
        animal.photo = store_image(upload, f'{shop_folder(request.user)}/animals', ANIMAL_PHOTO_SIZE, 'photo') if upload else ''
        animal.save(update_fields=['photo'])
        delete_stored(old)


class BreedingAnimalList(AnimalPhotoMixin, APIView):
    """GET the signed-in user's breeding animals; POST adds one (multipart, with an optional `photo`)."""
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def get(self, request):
        animals = BreedingAnimal.objects.filter(account=request.user)
        return Response(BreedingAnimalSerializer(animals, many=True, context={'request': request}).data)

    def post(self, request):
        limit = settings.SHOP_MAX_BREEDING_ANIMALS
        serializer = BreedingAnimalSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        with transaction.atomic():
            # Locks the account row so two quick adds can't both slip under the limit.
            type(request.user).objects.select_for_update().filter(pk=request.user.pk).first()
            animals = BreedingAnimal.objects.filter(account=request.user)
            if animals.count() >= limit:
                raise ValidationError({'detail': _('A shop page can show up to %(count)s breeding animals.') % {'count': limit}})
            last = animals.aggregate(last=Max('position'))['last']
            animal = serializer.save(account=request.user, position=0 if last is None else last + 1)
        self.save_photo(request, animal)
        return Response(BreedingAnimalSerializer(animal, context={'request': request}).data, status=status.HTTP_201_CREATED)


class BreedingAnimalDetail(AnimalPhotoMixin, APIView):
    """PATCH (multipart or JSON) or DELETE one of the signed-in user's breeding animals."""
    permission_classes = [permissions.IsAuthenticated]
    parser_classes = [JSONParser, MultiPartParser, FormParser]

    def animal(self, request, pk):
        # Someone else's animal is a 404, the same as one that doesn't exist.
        return get_object_or_404(BreedingAnimal, pk=pk, account=request.user)

    def patch(self, request, pk):
        animal = self.animal(request, pk)
        serializer = BreedingAnimalSerializer(animal, data=request.data, partial=True, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save()
        self.save_photo(request, animal)
        return Response(BreedingAnimalSerializer(animal, context={'request': request}).data)

    def delete(self, request, pk):
        self.animal(request, pk).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class BreedingAnimalOrder(APIView):
    """POST {ids: [...]}: the user's breeding animals in their new order, every one exactly once."""
    permission_classes = [permissions.IsAuthenticated]

    def post(self, request):
        ids = request.data.get('ids')
        animals = {animal.pk: animal for animal in BreedingAnimal.objects.filter(account=request.user)}
        if not isinstance(ids, list) or sorted(map(str, ids)) != sorted(map(str, animals)):
            raise ValidationError({'ids': [_('List each of your breeding animals exactly once.')]})
        for position, pk in enumerate(ids):
            animal = animals[int(pk)]
            if animal.position != position:
                animal.position = position
                animal.save(update_fields=['position'])
        ordered = sorted(animals.values(), key=lambda animal: animal.position)
        return Response(BreedingAnimalSerializer(ordered, many=True, context={'request': request}).data)
