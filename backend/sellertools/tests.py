from datetime import timedelta
from decimal import Decimal

from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account
from market import services as market
from post import expiry
from post.models import ClutchAnimal, EquipmentPost, LiveAnimalPost, Species

from .models import SavedReply


class SellerToolsBase(APITestCase):
    def setUp(self):
        self.seller = Account.objects.create_user(username='breeder', email='breeder@example.com', password='pass12345')
        self.buyer = Account.objects.create_user(username='buyer1', email='buyer1@example.com', password='pass12345')
        self.species = Species.objects.create(name='Tool Geckos')

    def animal(self, **fields):
        return LiveAnimalPost.objects.create(account=self.seller, species=self.species, title=fields.pop('title', 'Gecko'), contact_info='{}', **fields)


class SavedReplyTests(SellerToolsBase):
    def test_a_seller_keeps_private_saved_replies_that_may_hold_their_own_details(self):
        self.client.force_authenticate(self.seller)
        response = self.client.post(reverse('saved-reply-list'), {'title': 'Shipping', 'body': 'Add me on LINE: breeder99'}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(len(self.client.get(reverse('saved-reply-list')).data), 1)
        self.client.force_authenticate(self.buyer)
        self.assertEqual(self.client.get(reverse('saved-reply-list')).data, [])
        self.assertEqual(self.client.get(reverse('saved-reply-detail', args=[response.data['id']])).status_code, 404)

    @override_settings(SAVED_REPLIES_MAX=2)
    def test_the_number_of_saved_replies_is_capped(self):
        for index in range(2):
            SavedReply.objects.create(account=self.seller, title=f'R{index}', body='Hi')
        self.client.force_authenticate(self.seller)
        response = self.client.post(reverse('saved-reply-list'), {'title': 'One more', 'body': 'Hi'}, format='json')
        self.assertEqual(response.status_code, 400)


class AwayModeTests(SellerToolsBase):
    def setUp(self):
        super().setUp()
        self.post = self.animal()
        self.url = reverse('seller-away')

    def go_away(self, **data):
        self.client.force_authenticate(self.seller)
        return self.client.put(self.url, {'away': True, **data}, format='json')

    def test_away_sellers_listings_say_so_and_take_no_inquiries(self):
        until = timezone.localdate() + timedelta(days=5)
        response = self.go_away(away_until=until.isoformat(), away_message='At the Taichung expo')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data['away'])

        self.client.force_authenticate(self.buyer)
        listing = self.client.get(reverse('live-animal-detail', args=[self.post.pk])).data
        self.assertEqual(listing['seller']['away'], {'until': until.isoformat(), 'message': 'At the Taichung expo'})
        response = self.client.post(reverse('live-animal-contact', args=[self.post.pk]))
        self.assertEqual(response.status_code, 400)
        self.assertIn(until.isoformat(), response.data['detail'])

    def test_away_mode_ends_by_itself_after_the_last_day(self):
        self.go_away(away_until=timezone.localdate().isoformat())
        Account.objects.filter(pk=self.seller.pk).update(away_until=timezone.localdate() - timedelta(days=1))
        self.client.force_authenticate(self.buyer)
        self.assertIsNone(self.client.get(reverse('live-animal-detail', args=[self.post.pk])).data['seller']['away'])
        self.assertEqual(self.client.post(reverse('live-animal-contact', args=[self.post.pk])).status_code, 200)

    def test_turning_it_off_and_bad_input(self):
        self.assertEqual(self.go_away(away_until=(timezone.localdate() - timedelta(days=1)).isoformat()).status_code, 400)
        self.assertEqual(self.go_away(away_message='Call 0912 345 678').status_code, 400)
        self.go_away()
        response = self.client.put(self.url, {'away': False}, format='json')
        self.assertFalse(response.data['away'])
        self.seller.refresh_from_db()
        self.assertIsNone(self.seller.away_since)

    @override_settings(LISTING_EXPIRE_DAYS=60, LISTING_EXPIRY_GRACE_DAYS=14)
    def test_listings_of_an_away_seller_are_not_expired(self):
        LiveAnimalPost.objects.filter(pk=self.post.pk).update(created_at=timezone.now() - timedelta(days=90))
        self.go_away()
        self.assertEqual(expiry.run(), (0, 0))


class SalesRecordTests(SellerToolsBase):
    def test_sold_listings_and_clutch_animals_with_prices_in_the_record_and_spreadsheet(self):
        sold = self.animal(title='=Lilly White', price=Decimal('8000'), genetics='Lilly White', sex='0.1')
        sold.status = 'sold'
        sold.save()
        market.record_sale_price(sold, Decimal('7500'))
        clutch = self.animal(title='Clutch 2026')
        ClutchAnimal.objects.create(post=clutch, label='A', price=Decimal('3000'), status='sold', genetics='Pastel')
        ClutchAnimal.objects.create(post=clutch, label='B', price=Decimal('3000'))
        self.animal(title='Still for sale')
        tank = EquipmentPost.objects.create(account=self.seller, title='Tank', contact_info='{}', status='sold', price=Decimal('900'))
        EquipmentPost.objects.create(account=self.buyer, title='Not mine', contact_info='{}', status='sold')

        self.client.force_authenticate(self.seller)
        data = self.client.get(reverse('seller-sales')).data
        titles = sorted((row['title'], row['label']) for row in data['results'])
        self.assertEqual(titles, [('=Lilly White', ''), ('Clutch 2026', 'A'), ('Tank', '')])
        self.assertEqual(data['summary'], {'count': 3, 'priced_count': 1, 'sale_total': '7500.00'})
        self.assertTrue(any(row['listing_id'] == tank.pk for row in data['results']))

        response = self.client.get(reverse('seller-sales-download'))
        self.assertEqual(response.status_code, 200)
        self.assertIn('attachment', response['Content-Disposition'])
        text = response.content.decode('utf-8')
        self.assertTrue(text.startswith('\ufeff'))
        self.assertIn("'=Lilly White", text)  # a formula-looking title stays text
        self.assertIn('7500.00', text)

    def test_the_record_needs_a_sign_in(self):
        self.assertEqual(self.client.get(reverse('seller-sales')).status_code, 401)
