from django.core import mail
from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from account.models import Account, Block
from alerts.models import Alert
from post.models import LiveAnimalPost, Species

from .models import HatchPlan, WaitlistSpot


def results(data):
    return data['results'] if isinstance(data, dict) else data


class HatchWaitlistTests(APITestCase):
    def setUp(self):
        self.breeder = Account.objects.create_user(username='h_breeder', email='hb@example.com', password='pass1234')
        self.buyer = Account.objects.create_user(username='h_buyer', email='hbuy@example.com', password='pass1234')
        self.second = Account.objects.create_user(username='h_second', email='hs@example.com', password='pass1234')
        self.species = Species.objects.create(name='Hatch Pythons')

    def announce(self, **fields):
        self.client.force_authenticate(self.breeder)
        data = {
            'title': 'Pastel het Pied x Pied', 'species': self.species.pk, 'female': 'Pastel het Pied', 'male': 'Pied',
            'expected_hatch': '2027-05-01', 'price_from': '3000', 'price_to': '12000', 'location': 'TPE', **fields,
        }
        return self.client.post(reverse('hatch-plan-list'), data, format='json')

    def join(self, plan_id, user, note=''):
        self.client.force_authenticate(user)
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.post(reverse('hatch-plan-waitlist', args=[plan_id]), {'note': note}, format='json')

    def test_a_breeder_announces_a_plan_that_anyone_can_read_without_contact_details(self):
        self.assertEqual(self.announce().status_code, 201)
        self.client.force_authenticate(None)
        plan = results(self.client.get(reverse('hatch-plan-list'), {'species': self.species.pk}).data)[0]
        self.assertEqual((plan['breeder'], plan['species_name'], plan['queue_count']), ('h_breeder', 'Hatch Pythons', 0))
        self.assertIsNone(plan['my_spot'])
        self.assertNotIn('hb@example.com', str(plan))

    def test_a_plan_needs_a_species_and_a_sensible_price_range(self):
        self.assertEqual(self.announce(species=None).status_code, 400)
        response = self.announce(price_from='5000', price_to='1000')
        self.assertEqual(response.status_code, 400)
        self.assertIn('price_to', response.data)

    @override_settings(HATCH_PLAN_MAX_OPEN=1)
    def test_a_breeder_has_a_limited_number_of_open_plans(self):
        plan_id = self.announce().data['id']
        self.assertEqual(self.announce(title='Another').status_code, 400)
        self.client.patch(reverse('hatch-plan-detail', args=[plan_id]), {'status': 'closed'}, format='json')
        self.assertEqual(self.announce(title='Another').status_code, 201)
        # Reopening the closed one would go over the limit again.
        self.assertEqual(self.client.patch(reverse('hatch-plan-detail', args=[plan_id]), {'status': 'planned'}, format='json').status_code, 400)

    def test_buyers_queue_in_order_and_the_breeder_is_alerted(self):
        plan_id = self.announce().data['id']
        first = self.join(plan_id, self.buyer, note='A female please')
        self.assertEqual(first.status_code, 201)
        self.assertEqual(first.data['my_spot']['position'], 1)
        second = self.join(plan_id, self.second)
        self.assertEqual((second.data['my_spot']['position'], second.data['queue_count']), (2, 2))
        self.assertEqual(Alert.objects.filter(account=self.breeder, link=f'/hatches/{plan_id}').count(), 2)
        self.assertEqual(self.join(plan_id, self.second).status_code, 400)
        # Only the breeder reads the queue.
        url = reverse('hatch-plan-waitlist', args=[plan_id])
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_authenticate(self.breeder)
        queue = self.client.get(url).data
        self.assertEqual([(s['buyer'], s['position'], s['note']) for s in queue], [('h_buyer', 1, 'A female please'), ('h_second', 2, '')])
        self.assertNotIn('hbuy@example.com', str(queue))

    def test_leaving_moves_everyone_up_and_joining_again_goes_to_the_back(self):
        plan_id = self.announce().data['id']
        self.join(plan_id, self.buyer)
        self.join(plan_id, self.second)
        self.client.force_authenticate(self.buyer)
        url = reverse('hatch-plan-waitlist', args=[plan_id])
        self.assertEqual(self.client.delete(url).status_code, 204)
        self.assertEqual(self.client.delete(url).status_code, 404)
        self.client.force_authenticate(self.second)
        self.assertEqual(self.client.get(reverse('hatch-plan-detail', args=[plan_id])).data['my_spot']['position'], 1)
        self.assertEqual(self.join(plan_id, self.buyer).data['my_spot']['position'], 2)

    def test_no_joining_your_own_closed_full_or_blocked_plans(self):
        plan_id = self.announce(max_spots=1).data['id']
        self.assertEqual(self.join(plan_id, self.breeder).status_code, 400)
        Block.objects.create(blocker=self.breeder, blocked=self.buyer)
        self.assertEqual(self.join(plan_id, self.buyer).status_code, 403)
        Block.objects.all().delete()
        self.assertEqual(self.join(plan_id, self.buyer).status_code, 201)
        self.assertEqual(self.join(plan_id, self.second).data['detail'], 'This hatch waitlist is full.')
        HatchPlan.objects.update(max_spots=None, status='closed')
        self.assertEqual(self.join(plan_id, self.second).status_code, 400)

    def test_status_changes_alert_everyone_waiting(self):
        plan_id = self.announce().data['id']
        self.join(plan_id, self.buyer)
        self.client.force_authenticate(self.breeder)
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.patch(reverse('hatch-plan-detail', args=[plan_id]), {'status': 'hatched'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Alert.objects.filter(account=self.buyer, link=f'/hatches/{plan_id}').count(), 1)

    def test_the_breeder_offers_a_hatchling_with_a_listing_and_the_buyer_is_told(self):
        plan_id = self.announce().data['id']
        self.join(plan_id, self.buyer)
        spot = WaitlistSpot.objects.get(account=self.buyer)
        listing = LiveAnimalPost.objects.create(account=self.breeder, species=self.species, title='Pied hatchling', contact_info='{}')
        self.client.force_authenticate(self.breeder)
        response = self.client.post(reverse('waitlist-spot-offer', args=[spot.pk]), {'message': 'Yours if you want her', 'listing_id': listing.pk}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Alert.objects.filter(account=self.buyer, link=f'/hatches/{plan_id}').count(), 1)
        self.assertEqual([m.to for m in mail.outbox], [['hbuy@example.com']])
        self.client.force_authenticate(self.buyer)
        my_spot = self.client.get(reverse('hatch-plan-detail', args=[plan_id])).data['my_spot']
        self.assertEqual((my_spot['status'], my_spot['listing']['path']), ('offered', f'/posts/{listing.pk}'))
        joined = self.client.get(reverse('hatch-plan-joined')).data
        self.assertEqual([plan['id'] for plan in joined], [plan_id])

    def test_an_offer_can_only_point_at_the_breeders_own_listing_and_only_the_breeder_offers(self):
        plan_id = self.announce().data['id']
        self.join(plan_id, self.buyer)
        spot = WaitlistSpot.objects.get(account=self.buyer)
        theirs = LiveAnimalPost.objects.create(account=self.second, species=self.species, title='Not yours', contact_info='{}')
        self.client.force_authenticate(self.breeder)
        self.assertEqual(self.client.post(reverse('waitlist-spot-offer', args=[spot.pk]), {'listing_id': theirs.pk}, format='json').status_code, 400)
        self.client.force_authenticate(self.buyer)
        self.assertEqual(self.client.post(reverse('waitlist-spot-offer', args=[spot.pk]), {}, format='json').status_code, 404)

    def test_a_removed_buyer_drops_out_of_line_and_cannot_rejoin(self):
        plan_id = self.announce().data['id']
        self.join(plan_id, self.buyer)
        self.join(plan_id, self.second)
        spot = WaitlistSpot.objects.get(account=self.buyer)
        self.client.force_authenticate(self.breeder)
        self.assertEqual(self.client.post(reverse('waitlist-spot-remove', args=[spot.pk])).status_code, 200)
        self.assertEqual(self.client.post(reverse('waitlist-spot-offer', args=[spot.pk])).status_code, 400)
        self.client.force_authenticate(self.second)
        plan = self.client.get(reverse('hatch-plan-detail', args=[plan_id])).data
        self.assertEqual((plan['my_spot']['position'], plan['queue_count']), (1, 1))
        self.assertEqual(self.join(plan_id, self.buyer).status_code, 400)

    def test_closed_plans_leave_the_main_list_but_stay_on_the_breeders_profile(self):
        plan_id = self.announce(status='closed').data['id']
        self.client.force_authenticate(None)
        self.assertEqual(results(self.client.get(reverse('hatch-plan-list')).data), [])
        on_profile = results(self.client.get(reverse('hatch-plan-list'), {'breeder': self.breeder.pk}).data)
        self.assertEqual([plan['id'] for plan in on_profile], [plan_id])
