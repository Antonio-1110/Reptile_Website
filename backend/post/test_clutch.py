from datetime import timedelta
from decimal import Decimal

from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account
from auction.models import Auction
from features.switches import set_enabled
from market.models import ListingEvent

from .models import ClutchAnimal, LiveAnimalPost, Species


def animal(label, sex='unsexed', genetics='', price=None, status='available', **extra):
    return {'label': label, 'sex': sex, 'genetics': genetics, 'price': price, 'status': status, **extra}


class ClutchListingTests(APITestCase):
    def setUp(self):
        self.seller = Account.objects.create_user(username='clutch_seller', email='cs@example.com', password='pass1234')
        self.other = Account.objects.create_user(username='clutch_other', email='co@example.com', password='pass1234')
        self.species = Species.objects.create(name='Clutch Pythons')
        self.client.force_authenticate(self.seller)

    def create_clutch(self, animals, **fields):
        payload = {
            'title': 'Ball python clutch 2026', 'description': 'Six hatchlings', 'species': self.species.pk,
            'location': 'TPE', 'clutch': animals, **fields,
        }
        response = self.client.post(reverse('live-animal-list'), payload, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        return response

    def update_clutch(self, post_id, animals, user=None):
        if user is not None:
            self.client.force_authenticate(user)
        return self.client.patch(reverse('live-animal-detail', args=[post_id]), {'clutch': animals}, format='json')

    def test_a_listing_can_hold_a_clutch_with_each_animals_own_details(self):
        response = self.create_clutch([
            animal('A', sex='1.0', genetics='Pastel/Pied', price='4500'),
            animal('B', sex='0.1', genetics='Clown', price='3800'),
            animal('C', price='2500'),
        ])
        self.assertEqual([item['label'] for item in response.data['clutch']], ['A', 'B', 'C'])
        self.assertEqual(response.data['clutch'][0]['genes'], ['Pastel', 'Pied'])
        self.assertEqual(response.data['clutch_summary'], {'count': 3, 'available': 3, 'reserved': 0, 'sold': 0})
        # The listing's price is the cheapest animal still for sale.
        self.assertEqual(Decimal(response.data['price']), Decimal('2500'))
        self.assertEqual(ClutchAnimal.objects.filter(post_id=response.data['id']).count(), 3)

    def test_marking_animals_sold_moves_the_price_and_the_last_one_sells_the_listing(self):
        created = self.create_clutch([animal('A', price='4500'), animal('B', price='2500')]).data
        a, b = created['clutch']
        response = self.update_clutch(created['id'], [{**a}, {**b, 'status': 'sold'}])
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(Decimal(response.data['price']), Decimal('4500'))
        self.assertEqual(response.data['status'], 'available')

        response = self.update_clutch(created['id'], [{**a, 'status': 'reserved'}, {**b, 'status': 'sold'}])
        self.assertEqual(response.data['status'], 'reserved')
        response = self.update_clutch(created['id'], [{**a, 'status': 'sold'}, {**b, 'status': 'sold'}])
        self.assertEqual(response.data['status'], 'sold')
        self.assertEqual(response.data['clutch_summary']['sold'], 2)

    def test_each_animal_sold_is_recorded_as_its_own_sale(self):
        created = self.create_clutch([animal('A', sex='1.0', price='4500'), animal('B', sex='0.1', price='2500')]).data
        a, b = created['clutch']
        self.update_clutch(created['id'], [a, {**b, 'status': 'sold'}])
        sales = ListingEvent.objects.filter(listing_id=created['id'], kind='sold', clutch_animal_id__isnull=False)
        self.assertEqual([(event.clutch_animal_id, event.price, event.sex) for event in sales], [(b['id'], Decimal('2500'), '0.1')])
        # Saving again doesn't count the same sale twice.
        self.update_clutch(created['id'], [a, {**b, 'status': 'sold'}])
        self.assertEqual(sales.count(), 1)

    def test_animals_left_out_are_removed_and_new_ones_added(self):
        created = self.create_clutch([animal('A'), animal('B'), animal('C')]).data
        a, _b, c = created['clutch']
        response = self.update_clutch(created['id'], [c, a, animal('D')])
        self.assertEqual([item['label'] for item in response.data['clutch']], ['C', 'A', 'D'])
        self.assertEqual(response.data['clutch'][0]['id'], c['id'])

    def test_an_empty_clutch_turns_it_back_into_a_single_animal_listing(self):
        created = self.create_clutch([animal('A'), animal('B')]).data
        response = self.update_clutch(created['id'], [])
        self.assertEqual(response.data['clutch'], [])
        self.assertIsNone(response.data['clutch_summary'])

    def test_a_clutch_needs_two_animals_and_stays_under_the_limit(self):
        url = reverse('live-animal-list')
        base = {'title': 'One', 'description': 'x', 'species': self.species.pk}
        response = self.client.post(url, {**base, 'clutch': [animal('A')]}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('clutch', response.data)
        with override_settings(CLUTCH_MAX_ANIMALS=3):
            response = self.client.post(url, {**base, 'clutch': [animal(str(n)) for n in range(4)]}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('3', str(response.data['clutch']))

    def test_an_animal_of_another_listing_cannot_be_moved_in(self):
        first = self.create_clutch([animal('A'), animal('B')]).data
        second = self.create_clutch([animal('C'), animal('D')], title='Second clutch').data
        response = self.update_clutch(second['id'], [first['clutch'][0], animal('E')])
        self.assertEqual(response.status_code, 400)
        self.assertEqual(ClutchAnimal.objects.get(pk=first['clutch'][0]['id']).post_id, first['id'])

    def test_only_the_seller_can_change_the_clutch(self):
        created = self.create_clutch([animal('A'), animal('B')]).data
        response = self.update_clutch(created['id'], [animal('X'), animal('Y')], user=self.other)
        self.assertEqual(response.status_code, 403)
        self.assertEqual(sorted(ClutchAnimal.objects.values_list('label', flat=True)), ['A', 'B'])

    def test_marking_the_whole_listing_sold_sells_every_animal(self):
        created = self.create_clutch([animal('A', price='100'), animal('B', status='reserved', price='200')]).data
        response = self.client.patch(reverse('live-animal-detail', args=[created['id']]), {'status': 'sold'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(set(ClutchAnimal.objects.values_list('status', flat=True)), {'sold'})
        self.assertEqual(response.data['clutch_summary']['sold'], 2)

    def test_a_clutch_with_every_animal_sold_cannot_be_put_back_on_sale_as_a_whole(self):
        created = self.create_clutch([animal('A', status='sold'), animal('B', status='sold')]).data
        self.assertEqual(created['status'], 'sold')
        response = self.client.patch(reverse('live-animal-detail', args=[created['id']]), {'status': 'available'}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(LiveAnimalPost.objects.get(pk=created['id']).status, 'sold')

    def test_marketplace_filters_match_animals_still_for_sale(self):
        clutch = self.create_clutch([
            animal('A', sex='1.0', genetics='Pied', status='sold'),
            animal('B', sex='0.1', genetics='Clown'),
        ]).data
        single = LiveAnimalPost.objects.create(account=self.seller, species=self.species, title='Single male', contact_info='{}', sex='1.0')
        url = reverse('live-animal-list')
        ids = lambda **params: {item['id'] for item in self.client.get(url, params).data['results']}  # noqa: E731
        self.assertEqual(ids(sex='0.1'), {clutch['id']})
        self.assertEqual(ids(sex='1.0'), {single.pk})  # the clutch's male is sold
        self.assertEqual(ids(genes='Clown'), {clutch['id']})
        self.assertEqual(ids(genes='Pied'), set())

    def test_search_finds_a_clutch_by_an_animals_genes(self):
        created = self.create_clutch([animal('A', genetics='Banana'), animal('B', genetics='Clown')]).data
        results = self.client.get(reverse('live-animal-list'), {'search': 'banana'}).data['results']
        self.assertEqual([item['id'] for item in results], [created['id']])

    def test_lists_show_the_summary_but_not_every_animal(self):
        self.create_clutch([animal('A'), animal('B', status='sold')])
        item = self.client.get(reverse('live-animal-list')).data['results'][0]
        self.assertNotIn('clutch', item)
        self.assertEqual(item['clutch_summary'], {'count': 2, 'available': 1, 'reserved': 0, 'sold': 1})

    def test_a_clutch_listing_cannot_be_auctioned(self):
        set_enabled('auctions', True)
        self.seller.account_type = 'commercial'
        self.seller.save()
        created = self.create_clutch([animal('A'), animal('B')]).data
        response = self.client.post(reverse('auction-list'), {
            'live_animal_post': created['id'], 'starting_price': '1000', 'min_increment': '100',
            'ends_at': (timezone.now() + timedelta(days=3)).isoformat(),
        }, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('clutch', str(response.data).lower())
        self.assertFalse(Auction.objects.exists())

    @override_settings(CLUTCH_MAX_ANIMALS=12)
    def test_the_profile_tells_the_editor_how_many_animals_a_clutch_can_hold(self):
        self.assertEqual(self.client.get(reverse('profile')).data['max_clutch_animals'], 12)
