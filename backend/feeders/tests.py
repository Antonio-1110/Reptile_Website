from datetime import timedelta

from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account
from alerts.models import Alert
from post.models import EquipmentPost

from .models import RepeatOrder
from .services import send_due_reminders


def make(username, **fields):
    return Account.objects.create_user(username=username, email=f'{username}@example.com', password='pass12345', **fields)


class RepeatOrderTests(APITestCase):
    def setUp(self):
        self.seller = make('f_seller', line_id='seller-line')
        self.buyer = make('f_buyer')
        self.crickets = EquipmentPost.objects.create(account=self.seller, title='Medium crickets', category='feeders', contact_info='{}')

    def order(self, **fields):
        self.client.force_authenticate(self.buyer)
        data = {'listing': self.crickets.pk, 'quantity': '100 medium crickets', 'every_days': 14,
                'next_due': str(timezone.localdate()), **fields}
        return self.client.post(reverse('repeat-order-list'), data, format='json')

    def test_only_feeder_listings_take_repeat_orders(self):
        tank = EquipmentPost.objects.create(account=self.seller, title='Tank', category='enclosure', contact_info='{}')
        self.assertEqual(self.order(listing=tank.pk).status_code, 400)
        self.assertEqual(self.order().status_code, 201)

    def test_accepting_swaps_contact_details_and_reminders_follow_the_rhythm(self):
        order_id = self.order().data['id']
        self.assertIsNone(self.client.get(reverse('repeat-order-detail', args=[order_id])).data['contact'])
        self.assertEqual(self.client.post(reverse('repeat-order-accept', args=[order_id])).status_code, 403)
        self.client.force_authenticate(self.seller)
        self.assertEqual(self.client.post(reverse('repeat-order-accept', args=[order_id])).data['status'], 'active')
        self.client.force_authenticate(self.buyer)
        self.assertEqual(self.client.get(reverse('repeat-order-detail', args=[order_id])).data['contact']['line'], 'seller-line')

        today = timezone.localdate()
        self.assertEqual(send_due_reminders(today), 1)
        self.assertEqual(Alert.objects.filter(account__in=[self.buyer, self.seller]).count(), 2)
        self.assertEqual(RepeatOrder.objects.get(pk=order_id).next_due, today + timedelta(days=14))
        self.assertEqual(send_due_reminders(today), 0)

    def test_paused_orders_get_no_reminders_and_skipping_moves_the_date(self):
        order_id = self.order().data['id']
        RepeatOrder.objects.filter(pk=order_id).update(status='active')
        self.client.post(reverse('repeat-order-skip', args=[order_id]))
        self.assertEqual(RepeatOrder.objects.get(pk=order_id).next_due, timezone.localdate() + timedelta(days=14))
        self.client.post(reverse('repeat-order-pause', args=[order_id]))
        self.assertEqual(send_due_reminders(timezone.localdate() + timedelta(days=30)), 0)

    def test_no_orders_from_your_own_listing_or_twice_for_one(self):
        self.order()
        self.assertEqual(self.order().status_code, 400)
        self.client.force_authenticate(self.seller)
        response = self.client.post(reverse('repeat-order-list'), {
            'listing': self.crickets.pk, 'quantity': '1', 'every_days': 7, 'next_due': str(timezone.localdate())}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_rhythm_and_first_date_are_checked(self):
        self.assertEqual(self.order(every_days=3).status_code, 400)
        self.assertEqual(self.order(next_due=str(timezone.localdate() - timedelta(days=1))).status_code, 400)
