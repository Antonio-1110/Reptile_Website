from datetime import timedelta
from decimal import Decimal

from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account
from market.models import ListingEvent

from .models import EquipmentPost, LiveAnimalPost, Species


class SharePhotoTests(APITestCase):
    def test_a_listing_without_a_stored_photo_gets_a_plain_square(self):
        seller = Account.objects.create_user(username='sharer', email='sh@example.com', password='pass12345')
        post = EquipmentPost.objects.create(account=seller, title='Tank', contact_info='{}', image='https://upload.wikimedia.org/x.jpg')
        response = self.client.get(reverse('equipment-share-photo', args=[post.pk]))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'image/jpeg')

    def test_hidden_listings_have_no_share_photo(self):
        seller = Account.objects.create_user(username='sharer2', email='sh2@example.com', password='pass12345')
        post = EquipmentPost.objects.create(account=seller, title='Tank', contact_info='{}', is_hidden=True)
        self.assertEqual(self.client.get(reverse('equipment-share-photo', args=[post.pk])).status_code, 404)


class PriceDropBadgeTests(APITestCase):
    def setUp(self):
        self.seller = Account.objects.create_user(username='dropper', email='dr@example.com', password='pass12345')
        self.post = LiveAnimalPost.objects.create(
            account=self.seller, species=Species.objects.create(name='Drop Pythons'), title='Python', contact_info='{}',
            price=Decimal('5000'),
        )

    def price_was(self):
        return self.client.get(reverse('live-animal-detail', args=[self.post.pk])).data['price_was']

    def test_a_recent_cut_shows_the_old_price(self):
        self.post.price = Decimal('4000')
        self.post.save()
        self.assertEqual(Decimal(self.price_was()), Decimal('5000'))
        listed = self.client.get(reverse('live-animal-list')).data['results'][0]
        self.assertEqual(Decimal(listed['price_was']), Decimal('5000'))

    def test_a_rise_or_an_old_cut_shows_nothing(self):
        self.post.price = Decimal('6000')
        self.post.save()
        self.assertIsNone(self.price_was())
        self.post.price = Decimal('3000')
        self.post.save()
        ListingEvent.objects.filter(kind=ListingEvent.Kind.PRICE_CHANGED).update(happened_at=timezone.now() - timedelta(days=30))
        self.assertIsNone(self.price_was())
