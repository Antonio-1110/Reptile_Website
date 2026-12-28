from datetime import timedelta

from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account
from alerts.models import Alert

from .models import BoardingOffer


def make(username, **fields):
    return Account.objects.create_user(username=username, email=f'{username}@example.com', password='pass12345', **fields)


class BoardingTests(APITestCase):
    def setUp(self):
        self.sitter = make('b_sitter', line_id='sitter-line')
        self.owner = make('b_owner', phone_number='0933444555')
        self.client.force_authenticate(self.sitter)
        response = self.client.post(reverse('boarding-offer-list'), {
            'city': 'TPE', 'area': '信義區', 'animal_groups': ['snakes', 'geckos'], 'care_at': 'sitter',
            'price_note': 'NT$100 a day', 'max_animals': 4, 'description': 'Ten years of keeping snakes.',
        }, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.offer_id = response.data['id']

    def ask(self, **fields):
        self.client.force_authenticate(self.owner)
        today = timezone.localdate()
        data = {'offer': self.offer_id, 'animals': 'Two leopard geckos', 'start_date': str(today + timedelta(days=5)),
                'end_date': str(today + timedelta(days=10)), 'message': 'Going to Japan', **fields}
        return self.client.post(reverse('boarding-request-list'), data, format='json')

    def test_offers_are_listed_by_city_and_animal_group_without_contact_details(self):
        self.client.force_authenticate(None)
        response = self.client.get(reverse('boarding-offer-list'), {'city': 'TPE', 'group': 'geckos'})
        self.assertEqual(response.data['count'], 1)
        self.assertNotIn('sitter-line', str(response.data))
        self.assertEqual(self.client.get(reverse('boarding-offer-list'), {'group': 'turtles'}).data['count'], 0)

    def test_one_offer_per_keeper_and_no_contact_details_in_it(self):
        response = self.client.post(reverse('boarding-offer-list'), {'city': 'TPE', 'animal_groups': ['snakes']}, format='json')
        self.assertEqual(response.status_code, 400)
        response = self.client.patch(reverse('boarding-offer-detail', args=[self.offer_id]), {'description': 'LINE: sitter-line'}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_details_are_swapped_only_when_the_sitter_accepts(self):
        with self.captureOnCommitCallbacks(execute=True):
            request_id = self.ask().data['id']
        self.assertTrue(Alert.objects.filter(account=self.sitter).exists())
        self.assertIsNone(self.client.get(reverse('boarding-request-detail', args=[request_id])).data['contact'])
        self.assertEqual(self.client.post(reverse('boarding-request-accept', args=[request_id])).status_code, 403)

        self.client.force_authenticate(self.sitter)
        accepted = self.client.post(reverse('boarding-request-accept', args=[request_id]))
        self.assertEqual(accepted.data['contact']['phone'], '0933444555')
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.get(reverse('boarding-request-detail', args=[request_id])).data['contact']['line'], 'sitter-line')

    def test_dates_must_be_ahead_and_in_order(self):
        today = timezone.localdate()
        self.assertEqual(self.ask(start_date=str(today - timedelta(days=1))).status_code, 400)
        self.assertEqual(self.ask(end_date=str(today + timedelta(days=2))).status_code, 400)
        self.assertEqual(self.ask(end_date=str(today + timedelta(days=200))).status_code, 400)

    def test_switched_off_offers_take_no_requests(self):
        BoardingOffer.objects.filter(pk=self.offer_id).update(is_active=False)
        self.assertEqual(self.ask().status_code, 400)

    def test_the_owner_cancels_and_the_sitter_cant_cancel_for_them(self):
        request_id = self.ask().data['id']
        self.client.force_authenticate(self.sitter)
        self.assertEqual(self.client.post(reverse('boarding-request-cancel', args=[request_id])).status_code, 403)
        self.client.force_authenticate(self.owner)
        self.assertEqual(self.client.post(reverse('boarding-request-cancel', args=[request_id])).data['status'], 'cancelled')

    def test_sitters_cant_ask_themselves(self):
        self.client.force_authenticate(self.sitter)
        today = timezone.localdate()
        response = self.client.post(reverse('boarding-request-list'), {
            'offer': self.offer_id, 'animals': 'x', 'start_date': str(today), 'end_date': str(today)}, format='json')
        self.assertEqual(response.status_code, 400)
