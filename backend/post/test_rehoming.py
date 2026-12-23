from datetime import timedelta
from decimal import Decimal

from django.db import IntegrityError, transaction
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account
from auction.models import Auction
from features.switches import set_enabled
from market.models import ListingEvent

from .models import LiveAnimalPost, Species

LIST_URL = reverse('live-animal-list')


def detail_url(post):
    return reverse('live-animal-detail', args=[post.pk])


class RehomingListingTests(APITestCase):
    def setUp(self):
        self.owner = Account.objects.create_user(username='rehomer', email='rehomer@example.com', password='pass1234')
        self.species = Species.objects.create(name='Leopard Geckos')
        self.client.force_authenticate(self.owner)

    def payload(self, **overrides):
        data = {
            'title': 'Gecko needs a new home', 'description': 'Moving abroad', 'location': 'TPE',
            'species': self.species.pk, 'is_rehoming': True, 'rehoming_reason': 'moving',
        }
        data.update(overrides)
        return data

    def make_listing(self, **fields):
        fields = {'account': self.owner, 'species': self.species, 'title': 'For sale', 'contact_info': '{}', **fields}
        return LiveAnimalPost.objects.create(**fields)

    def test_a_rehoming_listing_is_saved_as_free(self):
        response = self.client.post(LIST_URL, self.payload(), format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual((response.data['is_rehoming'], response.data['rehoming_reason']), (True, 'moving'))
        self.assertEqual(Decimal(response.data['price']), Decimal('0'))

    def test_a_rehoming_listing_cannot_ask_for_money(self):
        response = self.client.post(LIST_URL, self.payload(price='500'), format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('price', response.data)
        self.assertFalse(LiveAnimalPost.objects.exists())

    def test_a_listing_for_sale_keeps_no_rehoming_reason(self):
        response = self.client.post(LIST_URL, self.payload(is_rehoming=False, price='500'), format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual((response.data['rehoming_reason'], Decimal(response.data['price'])), ('', Decimal('500')))

    def test_turning_rehoming_off_clears_the_reason(self):
        post = self.make_listing(is_rehoming=True, rehoming_reason='time', price=0)
        response = self.client.patch(detail_url(post), {'is_rehoming': False, 'price': '800'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        post.refresh_from_db()
        self.assertEqual((post.is_rehoming, post.rehoming_reason, post.price), (False, '', Decimal('800')))

    def test_turning_a_priced_listing_into_rehoming_makes_it_free(self):
        post = self.make_listing(price=Decimal('1500'))
        response = self.client.patch(detail_url(post), {'is_rehoming': True, 'rehoming_reason': 'cost', 'price': None}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        post.refresh_from_db()
        self.assertEqual((post.is_rehoming, post.price), (True, Decimal('0')))

    def test_editing_a_rehoming_listing_keeps_it_free(self):
        post = self.make_listing(is_rehoming=True, price=0)
        self.assertEqual(self.client.patch(detail_url(post), {'price': '300'}, format='json').status_code, 400)
        self.assertEqual(self.client.patch(detail_url(post), {'status': 'sold'}, format='json').status_code, 200)

    def test_the_database_refuses_a_priced_rehoming_listing(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            self.make_listing(is_rehoming=True, price=Decimal('100'))

    def test_only_rehoming_listings_with_the_rehoming_filter(self):
        free = self.make_listing(is_rehoming=True, price=0, title='Free gecko')
        sale = self.make_listing(price=Decimal('2000'), title='Gecko for sale')
        self.client.force_authenticate(None)
        rehoming = self.client.get(LIST_URL, {'rehoming': 'true'}).data['results']
        for_sale = self.client.get(LIST_URL, {'rehoming': 'false'}).data['results']
        everything = self.client.get(LIST_URL).data['results']
        self.assertEqual([item['id'] for item in rehoming], [free.pk])
        self.assertEqual([item['id'] for item in for_sale], [sale.pk])
        self.assertEqual({item['id'] for item in everything}, {free.pk, sale.pk})

    def test_a_rehoming_listing_cannot_be_auctioned(self):
        set_enabled('auctions', True)
        Account.objects.filter(pk=self.owner.pk).update(account_type='commercial', is_paid_account=True)
        self.owner.refresh_from_db()
        self.client.force_authenticate(self.owner)
        post = self.make_listing(is_rehoming=True, price=0)
        response = self.client.post(reverse('auction-list'), {
            'live_animal_post': post.pk, 'starting_price': '500.00', 'min_increment': '50.00',
            'ends_at': (timezone.now() + timedelta(days=3)).isoformat(),
        }, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('rehoming', str(response.data['detail']))
        self.assertFalse(Auction.objects.exists())

    def test_a_listing_with_a_running_auction_cannot_become_a_rehoming(self):
        post = self.make_listing(price=Decimal('1500'))
        Auction.objects.create(
            seller=self.owner, live_animal_post=post, starting_price=Decimal('500'), min_increment=Decimal('50'),
            deposit_amount=Decimal('100'), currency='TWD', starts_at=timezone.now() - timedelta(minutes=1),
            ends_at=timezone.now() + timedelta(days=2),
        )
        response = self.client.patch(detail_url(post), {'is_rehoming': True}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('is_rehoming', response.data)

    def test_market_events_leave_out_the_price_of_a_free_adoption(self):
        response = self.client.post(LIST_URL, self.payload(), format='json')
        event = ListingEvent.objects.get(listing_id=response.data['id'], kind=ListingEvent.Kind.LISTED)
        self.assertIsNone(event.price)

    def test_a_saved_search_can_follow_the_rehoming_section(self):
        response = self.client.post(reverse('saved-search-list'), {'query': 'rehoming=true'}, format='json')
        self.assertEqual(response.status_code, 201, response.data)


class RehomingClutchTests(APITestCase):
    """A free adoption is one animal, so rehoming and clutch listings don't mix."""

    def setUp(self):
        self.owner = Account.objects.create_user(username='rehome_clutch', email='rc@example.com', password='pass1234')
        self.species = Species.objects.create(name='Corn Snakes')
        self.client.force_authenticate(self.owner)
        self.animals = [{'label': 'A', 'sex': '1.0', 'price': '1000'}, {'label': 'B', 'sex': '0.1', 'price': '1200'}]

    def test_a_rehoming_listing_cannot_be_a_clutch(self):
        response = self.client.post(LIST_URL, {
            'title': 'Babies to give away', 'description': 'x', 'location': 'TPE', 'species': self.species.pk,
            'is_rehoming': True, 'clutch': self.animals,
        }, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('clutch', response.data)
        self.assertFalse(LiveAnimalPost.objects.exists())

    def test_a_clutch_listing_cannot_be_turned_into_a_rehoming(self):
        created = self.client.post(LIST_URL, {
            'title': 'Clutch', 'description': 'x', 'location': 'TPE', 'species': self.species.pk, 'clutch': self.animals,
        }, format='json')
        self.assertEqual(created.status_code, 201, created.data)
        response = self.client.patch(detail_url(LiveAnimalPost.objects.get()), {'is_rehoming': True}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertFalse(LiveAnimalPost.objects.get().is_rehoming)
