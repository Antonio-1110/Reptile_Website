from django.urls import reverse
from rest_framework.test import APITestCase

from account.models import Account
from alerts.models import Alert

from . import protected
from .models import LiveAnimalPost, Species, SpeciesRequest


class ProtectedSpeciesBase(APITestCase):
    def setUp(self):
        self.seller = Account.objects.create_user(username='keeper', email='keeper@example.com', password='pass12345')
        self.client.force_authenticate(self.seller)
        self.allowed = Species.objects.create(name='Test Corn Snakes')
        self.banned = Species.objects.create(name='Test Box Turtles', trade_rule=Species.TradeRule.PROHIBITED, trade_rule_note='野生動物保育法 第35條')
        self.permit = Species.objects.create(name='Test Star Tortoises', trade_rule=Species.TradeRule.PERMIT, cites_appendix='I')

    def create(self, **data):
        payload = {'title': 'Nice animal', 'description': 'Eating well', 'price': '3000', 'location': 'TPE', **data}
        return self.client.post(reverse('live-animal-list'), payload, format='json')

    def public_ids(self):
        self.client.force_authenticate(None)
        ids = [row['id'] for row in self.client.get(reverse('live-animal-list')).data['results']]
        self.client.force_authenticate(self.seller)
        return ids


class ProhibitedSpeciesTests(ProtectedSpeciesBase):
    def test_a_prohibited_species_is_refused_with_the_reason(self):
        response = self.create(species=self.banned.pk)
        self.assertEqual(response.status_code, 400)
        self.assertIn('野生動物保育法', response.data['species'][0])
        self.assertFalse(LiveAnimalPost.objects.exists())

    def test_typing_a_prohibited_species_or_its_alias_is_refused(self):
        self.banned.aliases.create(name='食蛇龜測試')
        response = self.create(requested_species='食蛇龜測試')
        self.assertEqual(response.status_code, 400)
        self.assertFalse(SpeciesRequest.objects.exists())

    def test_typed_vipers_cobras_and_saltwater_crocodiles_are_refused_without_a_review(self):
        for name in ('Gaboon Viper', '眼鏡王蛇', 'Naja kaouthia', '河口鱷'):
            with self.subTest(name=name):
                response = self.create(requested_species=name)
                self.assertEqual(response.status_code, 400)
        self.assertFalse(SpeciesRequest.objects.exists())

    def test_harmless_names_that_look_alike_still_go_to_review(self):
        for name in ('False Coral Snake', 'Viper Boa', 'Mexican Black Kingsnake'):
            with self.subTest(name=name):
                self.assertFalse(protected.banned_group(name))
        self.assertEqual(self.create(requested_species='Mexican Black Kingsnake').status_code, 201)

    def test_prohibited_species_are_left_out_of_the_species_list(self):
        self.assertEqual(self.client.get(reverse('species-detail', args=[self.allowed.pk])).status_code, 200)
        self.assertEqual(self.client.get(reverse('species-detail', args=[self.banned.pk])).status_code, 404)

    def test_making_a_species_prohibited_takes_its_listings_down_and_tells_the_seller(self):
        post = LiveAnimalPost.objects.create(account=self.seller, species=self.allowed, title='Corn', contact_info='{}')
        self.allowed.trade_rule = Species.TradeRule.PROHIBITED
        self.allowed.save()
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(protected.apply_rule(self.allowed), 1)
        post.refresh_from_db()
        self.assertTrue(post.is_hidden)
        self.assertEqual(Alert.objects.filter(account=self.seller).count(), 1)

    def test_a_listing_already_up_can_still_be_marked_sold_after_its_species_is_banned(self):
        post = LiveAnimalPost.objects.create(account=self.seller, species=self.allowed, title='Corn', contact_info='{}')
        Species.objects.filter(pk=self.allowed.pk).update(trade_rule=Species.TradeRule.PROHIBITED)
        response = self.client.patch(reverse('live-animal-detail', args=[post.pk]), {'status': 'sold'}, format='json')
        self.assertEqual(response.status_code, 200)


class PermitSpeciesTests(ProtectedSpeciesBase):
    def test_a_permit_species_needs_a_permit_number(self):
        response = self.create(species=self.permit.pk)
        self.assertEqual(response.status_code, 400)
        self.assertIn('permit_number', response.data)

    def test_a_listing_with_a_permit_waits_for_staff_then_publishes(self):
        response = self.create(species=self.permit.pk, permit_number='府農林字第1130001號')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['permit_status'], 'pending')
        self.assertEqual(response.data['species_trade'], {'rule': 'permit', 'note': '', 'cites': 'I'})
        post = LiveAnimalPost.objects.get()
        self.assertNotIn(post.pk, self.public_ids())

        with self.captureOnCommitCallbacks(execute=True):
            protected.decide_permit(post, True)
        self.assertIn(post.pk, self.public_ids())
        self.assertEqual(Alert.objects.filter(account=self.seller).count(), 1)

        # Buyers see that it was checked, never the number.
        self.client.force_authenticate(None)
        data = self.client.get(reverse('live-animal-detail', args=[post.pk])).data
        self.assertEqual(data['permit_status'], 'approved')
        self.assertNotIn('permit_number', data)

    def test_changing_the_permit_number_sends_it_back_to_staff(self):
        self.create(species=self.permit.pk, permit_number='A-1')
        post = LiveAnimalPost.objects.get()
        protected.decide_permit(post, True)
        response = self.client.patch(reverse('live-animal-detail', args=[post.pk]), {'permit_number': 'A-2'}, format='json')
        self.assertEqual(response.data['permit_status'], 'pending')
        response = self.client.patch(reverse('live-animal-detail', args=[post.pk]), {'title': 'Renamed'}, format='json')
        self.assertEqual(response.data['permit_status'], 'pending')

    def test_a_rejected_permit_keeps_the_listing_off_with_the_reason(self):
        self.create(species=self.permit.pk, permit_number='A-1')
        post = LiveAnimalPost.objects.get()
        protected.decide_permit(post, False, 'Number not found')
        data = self.client.get(reverse('live-animal-detail', args=[post.pk])).data
        self.assertEqual((data['permit_status'], data['permit_note']), ('rejected', 'Number not found'))
        self.assertNotIn(post.pk, self.public_ids())

    def test_switching_to_an_allowed_species_drops_the_permit_check(self):
        self.create(species=self.permit.pk, permit_number='A-1')
        post = LiveAnimalPost.objects.get()
        response = self.client.patch(reverse('live-animal-detail', args=[post.pk]), {'species': self.allowed.pk}, format='json')
        self.assertEqual(response.data['permit_status'], '')
        self.assertIn(post.pk, self.public_ids())

    def test_making_a_species_need_a_permit_takes_its_listings_off_until_checked(self):
        post = LiveAnimalPost.objects.create(account=self.seller, species=self.allowed, title='Corn', contact_info='{}')
        self.allowed.trade_rule = Species.TradeRule.PERMIT
        self.allowed.save()
        protected.apply_rule(self.allowed)
        post.refresh_from_db()
        self.assertEqual(post.permit_status, 'needed')
        self.assertNotIn(post.pk, self.public_ids())
        self.allowed.trade_rule = Species.TradeRule.ALLOWED
        self.allowed.save()
        protected.apply_rule(self.allowed)
        self.assertIn(post.pk, self.public_ids())


class StaffPermitQueueTests(ProtectedSpeciesBase):
    def test_staff_approve_a_permit_from_the_queue(self):
        self.create(species=self.permit.pk, permit_number='A-1')
        post = LiveAnimalPost.objects.get()
        staff = Account.objects.create_user(username='mod', email='mod@example.com', password='pass12345', is_staff=True)
        from staff.permissions import issue_session
        self.client.force_authenticate(staff)
        session = issue_session(staff)
        headers = {'HTTP_X_STAFF_SESSION': session}
        queue = self.client.get(reverse('staff-permits'), **headers)
        self.assertEqual(queue.status_code, 200, queue.data)
        self.assertEqual([row['permit_number'] for row in queue.data], ['A-1'])
        response = self.client.post(reverse('staff-permit', args=[post.pk]), {'decision': 'approve'}, format='json', **headers)
        self.assertEqual(response.data, {'permit_status': 'approved'})
