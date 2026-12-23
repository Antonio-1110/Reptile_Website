from rest_framework import serializers
from common.contact_text import NoContactTextMixin

from .images import image_url
from .models import BreedingAnimal, Shop


class BreedingAnimalSerializer(NoContactTextMixin, serializers.ModelSerializer):
    contact_free_fields = ('name', 'morph', 'note')
    photo_url = serializers.SerializerMethodField()

    class Meta:
        model = BreedingAnimal
        fields = ['id', 'name', 'species', 'morph', 'sex', 'note', 'photo_url', 'position']
        read_only_fields = ['id', 'photo_url', 'position']

    def get_photo_url(self, animal):
        return image_url(self.context.get('request'), animal.photo)


class ShopSerializer(NoContactTextMixin, serializers.ModelSerializer):
    contact_free_fields = ('story',)
    """The signed-in seller's own shop settings (/api/v1/account/shop/)."""
    banner_url = serializers.SerializerMethodField()

    class Meta:
        model = Shop
        fields = ['story', 'banner_url', 'updated_at']
        read_only_fields = ['banner_url', 'updated_at']

    def get_banner_url(self, shop):
        return image_url(self.context.get('request'), shop.banner)

    def validate_story(self, story):
        return story.strip()


def public_shop(account, request):
    """The shop part of a seller's public page: banner, story and breeding animals."""
    shop = Shop.objects.filter(account=account).first()
    animals = BreedingAnimal.objects.filter(account=account)
    return {
        'banner_url': image_url(request, shop.banner) if shop else None,
        'story': shop.story if shop else '',
        'breeding_animals': BreedingAnimalSerializer(animals, many=True, context={'request': request}).data,
    }
