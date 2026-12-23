from datetime import timedelta
from decimal import Decimal

from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account
from alerts.models import Alert
from market.models import ListingDayView, ListingEvent

from . import expiry
from .models import ContactRequest, EquipmentPost, Favorite, LiveAnimalPost, Species


def make_animal(account, species, title='Test python', **fields):
    return LiveAnimalPost.objects.create(account=account, species=species, title=title, contact_info='{}', description='', **fields)


class ListingToolsBase(APITestCase):
    def setUp(self):
        self.seller = Account.objects.create_user(username='tools_seller', email='ts@example.com', password='pass1234')
        self.buyer = Account.objects.create_user(username='tools_buyer', email='tb@example.com', password='pass1234')
        self.species = Species.objects.create(name='Tools Pythons')

    def age(self, post, days):
        LiveAnimalPost.objects.filter(pk=post.pk).update(created_at=timezone.now() - timedelta(days=days))


@override_settings(LISTING_EXPIRE_DAYS=60, LISTING_EXPIRY_GRACE_DAYS=14)
class ListingExpiryTests(ListingToolsBase):
    def test_a_stale_listing_is_warned_first_then_expires_after_the_grace_period(self):
        post = make_animal(self.seller, self.species)
        self.age(post, 61)
        self.assertEqual(expiry.run(), (1, 0))
        post.refresh_from_db()
        self.assertIsNotNone(post.expiry_warned_at)
        self.assertEqual(Alert.objects.filter(account=self.seller).count(), 1)

        self.assertEqual(expiry.run(), (0, 0))  # warned once, still in its grace period
        LiveAnimalPost.objects.filter(pk=post.pk).update(expiry_warned_at=timezone.now() - timedelta(days=15))
        self.assertEqual(expiry.run(), (0, 1))
        post.refresh_from_db()
        self.assertEqual(post.status, LiveAnimalPost.Status.EXPIRED)

    def test_fresh_sold_and_hidden_listings_are_left_alone(self):
        make_animal(self.seller, self.species, title='Fresh')
        sold = make_animal(self.seller, self.species, title='Sold', status='sold')
        hidden = make_animal(self.seller, self.species, title='Hidden', is_hidden=True)
        self.age(sold, 90)
        self.age(hidden, 90)
        self.assertEqual(expiry.run(), (0, 0))

    def test_an_expired_listing_leaves_the_marketplace_but_its_page_stays(self):
        post = make_animal(self.seller, self.species, status='expired')
        listed = self.client.get(reverse('live-animal-list'))
        self.assertNotIn(post.pk, [item['id'] for item in listed.data['results']])
        self.assertEqual(self.client.get(reverse('live-animal-detail', args=[post.pk])).status_code, 200)

    def test_renewing_puts_it_back_and_restarts_the_clock(self):
        post = make_animal(self.seller, self.species, status='expired')
        LiveAnimalPost.objects.filter(pk=post.pk).update(expiry_warned_at=timezone.now())
        self.client.force_authenticate(self.seller)
        response = self.client.post(reverse('live-animal-renew', args=[post.pk]))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['status'], 'available')
        self.assertFalse(response.data['needs_renewal'])
        post.refresh_from_db()
        self.assertIsNotNone(post.renewed_at)
        self.assertIsNone(post.expiry_warned_at)

    def test_only_the_seller_can_renew(self):
        post = make_animal(self.seller, self.species, status='expired')
        self.client.force_authenticate(self.buyer)
        self.assertEqual(self.client.post(reverse('live-animal-renew', args=[post.pk])).status_code, 403)

    def test_sellers_cannot_set_a_listing_to_expired(self):
        post = make_animal(self.seller, self.species)
        self.client.force_authenticate(self.seller)
        response = self.client.patch(reverse('live-animal-detail', args=[post.pk]), {'status': 'expired'}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('status', response.data)

    def test_nobody_can_contact_the_seller_about_an_expired_listing(self):
        post = make_animal(self.seller, self.species, status='expired')
        self.client.force_authenticate(self.buyer)
        response = self.client.post(reverse('live-animal-contact', args=[post.pk]), {}, format='json')
        self.assertEqual(response.status_code, 400)


class SalePriceTests(ListingToolsBase):
    def test_the_seller_records_what_a_sold_listing_went_for(self):
        post = make_animal(self.seller, self.species, price=Decimal('3000'))
        post.status = 'sold'
        post.save()
        self.client.force_authenticate(self.seller)
        response = self.client.post(reverse('live-animal-sale-price', args=[post.pk]), {'amount': '2800'}, format='json')
        self.assertEqual(response.status_code, 204)
        event = ListingEvent.objects.get(listing_id=post.pk, kind=ListingEvent.Kind.SOLD)
        self.assertEqual(event.sale_price, Decimal('2800.00'))

    def test_the_listing_must_be_sold_and_the_amount_sensible(self):
        post = make_animal(self.seller, self.species)
        self.client.force_authenticate(self.seller)
        url = reverse('live-animal-sale-price', args=[post.pk])
        self.assertEqual(self.client.post(url, {'amount': '100'}, format='json').status_code, 400)
        post.status = 'sold'
        post.save()
        for amount in ['', 'abc', '-5', '0', 'NaN']:
            self.assertEqual(self.client.post(url, {'amount': amount}, format='json').status_code, 400, amount)

    def test_someone_else_cannot_set_the_sale_price(self):
        post = make_animal(self.seller, self.species, status='sold')
        self.client.force_authenticate(self.buyer)
        response = self.client.post(reverse('live-animal-sale-price', args=[post.pk]), {'amount': '1'}, format='json')
        self.assertEqual(response.status_code, 403)


class ListingPerformanceTests(ListingToolsBase):
    def test_the_seller_sees_views_saves_and_inquiries_per_listing(self):
        post = make_animal(self.seller, self.species)
        other = make_animal(self.seller, self.species, title='Quiet')
        make_animal(self.buyer, self.species, title='Not mine')
        today = timezone.localdate()
        ListingDayView.objects.create(listing_type='live_animal', listing_id=post.pk, date=today, views=4)
        ListingDayView.objects.create(listing_type='live_animal', listing_id=post.pk, date=today - timedelta(days=1), views=2)
        ListingDayView.objects.create(listing_type='live_animal', listing_id=post.pk, date=today - timedelta(days=40), views=99)
        Favorite.objects.create(account=self.buyer, live_animal_post=post)
        ContactRequest.objects.create(requester=self.buyer, live_animal_post=post)
        self.client.force_authenticate(self.seller)
        response = self.client.get(reverse('live-animal-performance'))
        self.assertEqual(response.status_code, 200)
        rows = {row['id']: row for row in response.data['results']}
        self.assertEqual(set(rows), {post.pk, other.pk})
        self.assertEqual((rows[post.pk]['views'], rows[post.pk]['saves'], rows[post.pk]['inquiries']), (6, 1, 1))
        self.assertEqual((rows[other.pk]['views'], rows[other.pk]['saves']), (0, 0))

    def test_equipment_has_its_own_numbers_and_signing_in_is_required(self):
        self.assertEqual(self.client.get(reverse('equipment-performance')).status_code, 401)
        EquipmentPost.objects.create(account=self.seller, title='Heat lamp', contact_info='{}')
        self.client.force_authenticate(self.seller)
        self.assertEqual(len(self.client.get(reverse('equipment-performance')).data['results']), 1)


class CareSheetTests(ListingToolsBase):
    def test_a_published_care_sheet_comes_in_both_languages(self):
        from .models import CareSheet
        CareSheet.objects.create(species=self.species, summary_en='Docile', summary_zh='溫馴', written_by='A breeder', is_published=True)
        response = self.client.get(reverse('species-care', args=[self.species.pk]))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['summary'], {'en': 'Docile', 'zh': '溫馴'})
        self.assertEqual(response.data['written_by'], 'A breeder')
        species = self.client.get(reverse('species-detail', args=[self.species.pk])).data
        self.assertTrue(species['has_care_sheet'])

    def test_an_unpublished_or_missing_sheet_is_not_found(self):
        from .models import CareSheet
        self.assertEqual(self.client.get(reverse('species-care', args=[self.species.pk])).status_code, 404)
        CareSheet.objects.create(species=self.species, summary_en='Draft')
        self.assertEqual(self.client.get(reverse('species-care', args=[self.species.pk])).status_code, 404)
        self.assertFalse(self.client.get(reverse('species-detail', args=[self.species.pk])).data['has_care_sheet'])


class EditingRenewsTests(ListingToolsBase):
    def test_editing_a_listing_on_sale_restarts_the_expiry_clock(self):
        post = make_animal(self.seller, self.species)
        LiveAnimalPost.objects.filter(pk=post.pk).update(expiry_warned_at=timezone.now())
        self.client.force_authenticate(self.seller)
        response = self.client.patch(reverse('live-animal-detail', args=[post.pk]), {'price': '900'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data['needs_renewal'])
        post.refresh_from_db()
        self.assertIsNone(post.expiry_warned_at)
        self.assertIsNotNone(post.renewed_at)

    def test_editing_an_expired_listing_leaves_it_expired(self):
        post = make_animal(self.seller, self.species, status='expired')
        self.client.force_authenticate(self.seller)
        response = self.client.patch(reverse('live-animal-detail', args=[post.pk]), {'price': '900'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data['needs_renewal'])


class OwnSellerPageTests(ListingToolsBase):
    def test_the_seller_is_told_it_is_their_own_page(self):
        make_animal(self.seller, self.species)
        url = reverse('seller-profile', args=[self.seller.pk])
        self.client.force_authenticate(self.seller)
        self.assertTrue(self.client.get(url).data['is_own'])
        self.client.force_authenticate(self.buyer)
        self.assertFalse(self.client.get(url).data['is_own'])
