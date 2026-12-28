from datetime import timedelta
from decimal import Decimal

from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account
from alerts.models import Alert
from post.models import ClutchAnimal, LiveAnimalPost, Species

from .models import Passport, PassportEntry, PassportTransfer


def make_account(username):
    return Account.objects.create_user(username=username, email=f'{username}@example.com', password='pass12345')


class PassportTestCase(APITestCase):
    def setUp(self):
        self.breeder = make_account('breeder')
        self.buyer = make_account('buyer')
        self.stranger = make_account('stranger')
        self.species = Species.objects.create(name='Ball Pythons')

    def passport(self, owner=None, **fields):
        owner = owner or self.breeder
        return Passport.objects.create(owner=owner, species=self.species, **fields)


class PassportCreateAndViewTests(PassportTestCase):
    def test_a_breeder_creates_a_passport_with_breeder_credit(self):
        self.client.force_authenticate(self.breeder)
        response = self.client.post('/api/v1/passports/', {
            'name': 'BP-26-01', 'species': self.species.pk, 'sex': '1.0', 'genetics': 'Pastel/het Pied',
            'hatch_date': '2026-06-01', 'i_bred_this': True,
        }, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        passport = Passport.objects.get(code=response.data['code'])
        self.assertEqual(passport.owner, self.breeder)
        self.assertEqual(passport.bred_by, self.breeder)
        self.assertEqual(len(passport.code), 8)

    def test_anyone_can_open_a_public_passport_but_not_a_private_one(self):
        public = self.passport(name='Public', bred_by=self.breeder)
        private = self.passport(name='Holdback', is_public=False)
        response = self.client.get(f'/api/v1/passports/{public.code}/')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['bred_by'], {'id': self.breeder.pk, 'username': 'breeder'})
        self.assertFalse(response.data['is_mine'])
        self.assertIsNone(response.data['open_transfer'])
        self.assertEqual(self.client.get(f'/api/v1/passports/{private.code}/').status_code, 404)
        self.client.force_authenticate(self.breeder)
        self.assertEqual(self.client.get(f'/api/v1/passports/{private.code}/').status_code, 200)

    def test_codes_typed_in_lowercase_still_open_the_passport(self):
        passport = self.passport()
        self.assertEqual(self.client.get(f'/api/v1/passports/{passport.code.lower()}/').status_code, 200)

    def test_the_list_is_only_your_own_animals_with_their_last_feeding(self):
        mine = self.passport(name='Mine')
        self.passport(owner=self.stranger, name='Theirs')
        PassportEntry.objects.create(passport=mine, kind='fed', date=timezone.localdate() - timedelta(days=3), recorded_by=self.breeder)
        PassportEntry.objects.create(passport=mine, kind='fed', date=timezone.localdate() - timedelta(days=10), recorded_by=self.breeder)
        self.client.force_authenticate(self.breeder)
        response = self.client.get('/api/v1/passports/')
        self.assertEqual([row['name'] for row in response.data], ['Mine'])
        self.assertEqual(response.data[0]['last_fed'], timezone.localdate() - timedelta(days=3))
        self.assertIsNone(response.data[0]['entries'])

    def test_someone_else_cannot_edit_or_delete_a_passport(self):
        passport = self.passport(name='Original')
        self.client.force_authenticate(self.stranger)
        self.assertEqual(self.client.patch(f'/api/v1/passports/{passport.code}/', {'name': 'Mine now'}, format='json').status_code, 403)
        self.assertEqual(self.client.delete(f'/api/v1/passports/{passport.code}/').status_code, 403)
        passport.refresh_from_db()
        self.assertEqual(passport.name, 'Original')

    def test_hatch_dates_in_the_future_are_refused(self):
        self.client.force_authenticate(self.breeder)
        tomorrow = (timezone.localdate() + timedelta(days=1)).isoformat()
        response = self.client.post('/api/v1/passports/', {'hatch_date': tomorrow}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('hatch_date', response.data)

    @override_settings(PASSPORT_MAX_PER_ACCOUNT=1)
    def test_the_passport_limit_is_enforced(self):
        self.passport()
        self.client.force_authenticate(self.breeder)
        self.assertEqual(self.client.post('/api/v1/passports/', {'name': 'Two'}, format='json').status_code, 400)


class PassportParentsAndListingTests(PassportTestCase):
    def test_parents_must_be_your_own_animals_of_the_right_sex(self):
        sire, dam = self.passport(name='Sire', sex='1.0'), self.passport(name='Dam', sex='0.1')
        foreign = self.passport(owner=self.stranger, sex='1.0')
        self.client.force_authenticate(self.breeder)
        response = self.client.post('/api/v1/passports/', {'sire': sire.code, 'dam': dam.code}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        child = self.client.get(f'/api/v1/passports/{response.data["code"]}/').data
        self.assertEqual(child['sire_info']['name'], 'Sire')
        self.assertEqual(self.client.get(f'/api/v1/passports/{sire.code}/').data['offspring'][0]['code'], response.data['code'])
        self.assertEqual(self.client.post('/api/v1/passports/', {'sire': foreign.code}, format='json').status_code, 400)
        self.assertEqual(self.client.post('/api/v1/passports/', {'sire': dam.code}, format='json').status_code, 400)
        self.assertEqual(self.client.post('/api/v1/passports/', {'dam': sire.code}, format='json').status_code, 400)

    def test_a_passport_made_from_a_listing_borrows_its_photo_and_the_listing_links_back(self):
        post = LiveAnimalPost.objects.create(
            account=self.breeder, species=self.species, title='Pastel male', description='',
            contact_info='{}', image='https://example.com/cover.jpg',
        )
        self.client.force_authenticate(self.breeder)
        response = self.client.post('/api/v1/passports/', {'listing': post.pk}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['photo'], 'https://example.com/cover.jpg')
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(f'/api/v1/posts/live-animals/{post.pk}/').data['passport'], response.data['code'])

    def test_you_cannot_attach_someone_elses_listing(self):
        post = LiveAnimalPost.objects.create(account=self.stranger, species=self.species, title='Theirs', contact_info='{}')
        self.client.force_authenticate(self.breeder)
        self.assertEqual(self.client.post('/api/v1/passports/', {'listing': post.pk}, format='json').status_code, 400)


class PassportClutchAndLogTests(PassportTestCase):
    def test_a_whole_clutch_is_made_in_one_go(self):
        sire, dam = self.passport(sex='1.0'), self.passport(sex='0.1')
        self.client.force_authenticate(self.breeder)
        response = self.client.post('/api/v1/passports/clutch/', {
            'count': 6, 'name_prefix': 'C26A', 'species': self.species.pk, 'hatch_date': '2026-07-01',
            'sire': sire.code, 'dam': dam.code,
        }, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual([row['name'] for row in response.data], [f'C26A-{n}' for n in range(1, 7)])
        clutch = Passport.objects.filter(name__startswith='C26A')
        self.assertEqual(clutch.count(), 6)
        self.assertTrue(all(p.bred_by == self.breeder and p.sire == sire and p.dam == dam for p in clutch))

    def test_a_clutch_is_capped_and_respects_the_passport_limit(self):
        self.client.force_authenticate(self.breeder)
        self.assertEqual(self.client.post('/api/v1/passports/clutch/', {'count': 31}, format='json').status_code, 400)
        with self.settings(PASSPORT_MAX_PER_ACCOUNT=3):
            self.assertEqual(self.client.post('/api/v1/passports/clutch/', {'count': 4}, format='json').status_code, 400)
        self.assertFalse(Passport.objects.exists())

    def test_one_feeding_is_logged_for_many_animals(self):
        animals = [self.passport(name=f'A{n}') for n in range(3)]
        self.client.force_authenticate(self.breeder)
        response = self.client.post('/api/v1/passports/log/', {
            'codes': [a.code.lower() for a in animals], 'kind': 'fed', 'date': timezone.localdate().isoformat(),
            'food': 'Frozen fuzzy mouse',
        }, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(PassportEntry.objects.filter(kind='fed', food='Frozen fuzzy mouse').count(), 3)

    def test_logging_for_many_refuses_animals_that_are_not_yours(self):
        mine, theirs = self.passport(), self.passport(owner=self.stranger)
        self.client.force_authenticate(self.breeder)
        response = self.client.post('/api/v1/passports/log/', {
            'codes': [mine.code, theirs.code], 'kind': 'fed', 'date': timezone.localdate().isoformat(),
        }, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertFalse(PassportEntry.objects.exists())

    def test_weights_need_a_number_and_are_logged_one_at_a_time(self):
        passport = self.passport()
        self.client.force_authenticate(self.breeder)
        url = f'/api/v1/passports/{passport.code}/entries/'
        today = timezone.localdate().isoformat()
        self.assertEqual(self.client.post(url, {'kind': 'weight', 'date': today}, format='json').status_code, 400)
        response = self.client.post(url, {'kind': 'weight', 'date': today, 'weight_grams': '85.5'}, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['recorded_by_role'], 'keeper')
        batch = self.client.post('/api/v1/passports/log/', {'codes': [passport.code], 'kind': 'weight', 'date': today}, format='json')
        self.assertEqual(batch.status_code, 400)

    def test_only_the_keeper_adds_log_lines(self):
        passport = self.passport()
        self.client.force_authenticate(self.stranger)
        response = self.client.post(f'/api/v1/passports/{passport.code}/entries/', {
            'kind': 'fed', 'date': timezone.localdate().isoformat(),
        }, format='json')
        self.assertEqual(response.status_code, 403)


class PassportHandOverTests(PassportTestCase):
    def setUp(self):
        super().setUp()
        self.animal = self.passport(name='BP-26-01', bred_by=self.breeder)
        PassportEntry.objects.create(passport=self.animal, kind='fed', date=timezone.localdate(), recorded_by=self.breeder)

    def start(self):
        self.client.force_authenticate(self.breeder)
        response = self.client.post(f'/api/v1/passports/{self.animal.code}/transfer/')
        self.assertEqual(response.status_code, 201)
        return response.data['token']

    def test_the_buyer_claims_the_passport_and_keeps_its_history_and_breeder_credit(self):
        token = self.start()
        self.client.force_authenticate(self.buyer)
        preview = self.client.get(f'/api/v1/passports/claim/?token={token}')
        self.assertEqual(preview.status_code, 200)
        self.assertEqual(preview.data['from'], 'breeder')
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post('/api/v1/passports/claim/', {'token': token}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.animal.refresh_from_db()
        self.assertEqual(self.animal.owner, self.buyer)
        self.assertEqual(self.animal.bred_by, self.breeder)
        page = self.client.get(f'/api/v1/passports/{self.animal.code}/').data
        self.assertEqual(page['keepers'], 2)
        self.assertEqual(page['entries'][0]['recorded_by_role'], 'breeder')
        self.assertFalse(page['entries'][0]['can_delete'])
        self.assertTrue(Alert.objects.filter(account=self.breeder).exists())

    def test_after_the_sale_the_breeder_can_no_longer_edit_and_the_buyer_cannot_drop_the_credit(self):
        token = self.start()
        self.client.force_authenticate(self.buyer)
        self.client.post('/api/v1/passports/claim/', {'token': token}, format='json')
        self.client.patch(f'/api/v1/passports/{self.animal.code}/', {'i_bred_this': False}, format='json')
        self.animal.refresh_from_db()
        self.assertEqual(self.animal.bred_by, self.breeder)
        self.client.force_authenticate(self.breeder)
        response = self.client.patch(f'/api/v1/passports/{self.animal.code}/', {'name': 'Taken back'}, format='json')
        self.assertEqual(response.status_code, 403)

    def test_the_keeper_cannot_delete_the_breeders_log_lines(self):
        token = self.start()
        self.client.force_authenticate(self.buyer)
        self.client.post('/api/v1/passports/claim/', {'token': token}, format='json')
        entry = self.animal.entries.get()
        response = self.client.delete(f'/api/v1/passports/{self.animal.code}/entries/{entry.pk}/')
        self.assertEqual(response.status_code, 403)
        self.assertTrue(PassportEntry.objects.filter(pk=entry.pk).exists())

    def test_a_link_works_once(self):
        token = self.start()
        self.client.force_authenticate(self.buyer)
        self.client.post('/api/v1/passports/claim/', {'token': token}, format='json')
        self.client.force_authenticate(self.stranger)
        self.assertEqual(self.client.post('/api/v1/passports/claim/', {'token': token}, format='json').status_code, 400)
        self.animal.refresh_from_db()
        self.assertEqual(self.animal.owner, self.buyer)

    def test_expired_and_cancelled_links_are_refused(self):
        token = self.start()
        PassportTransfer.objects.filter(token=token).update(expires_at=timezone.now() - timedelta(minutes=1))
        self.client.force_authenticate(self.buyer)
        self.assertEqual(self.client.post('/api/v1/passports/claim/', {'token': token}, format='json').status_code, 400)
        token = self.start()
        self.client.delete(f'/api/v1/passports/{self.animal.code}/transfer/')
        self.client.force_authenticate(self.buyer)
        self.assertEqual(self.client.post('/api/v1/passports/claim/', {'token': token}, format='json').status_code, 400)

    def test_a_new_link_replaces_the_old_one(self):
        first = self.start()
        second = self.start()
        self.assertNotEqual(first, second)
        self.assertFalse(PassportTransfer.objects.filter(token=first).exists())
        self.assertEqual(self.client.get(f'/api/v1/passports/{self.animal.code}/').data['open_transfer']['token'], second)

    def test_the_keeper_cannot_claim_their_own_link(self):
        token = self.start()
        self.assertEqual(self.client.post('/api/v1/passports/claim/', {'token': token}, format='json').status_code, 400)

    def test_signing_in_is_needed_to_claim(self):
        token = self.start()
        self.client.force_authenticate(None)
        self.assertEqual(self.client.post('/api/v1/passports/claim/', {'token': token}, format='json').status_code, 401)


@override_settings(AUCTION_PAYMENT_GATEWAY='auction.payments.InstantPaymentGateway')
class PassportAuctionSaleTests(PassportTestCase):
    def test_a_completed_auction_sale_hands_the_passport_to_the_winner(self):
        from auction import services as auction_services
        from auction.models import Auction, Order
        from auction.orders import confirm_received, mark_handed_over, pay_order
        from features.switches import set_enabled

        set_enabled('auctions', True)
        post = LiveAnimalPost.objects.create(account=self.breeder, species=self.species, title='Pied', contact_info='{}')
        passport = self.passport(live_animal_post=post, bred_by=self.breeder)
        auction = Auction.objects.create(
            seller=self.breeder, live_animal_post=post, starting_price=Decimal('5000'), min_increment=Decimal('100'),
            deposit_amount=Decimal('500'), currency='TWD', starts_at=timezone.now() - timedelta(minutes=1),
            ends_at=timezone.now() + timedelta(days=1),
        )
        deposit, _ = auction_services.request_deposit(auction, self.buyer)
        auction_services.confirm_deposit(deposit)
        auction_services.place_bid(auction, self.buyer, '5000')
        Auction.objects.filter(pk=auction.pk).update(ends_at=timezone.now() - timedelta(seconds=1))
        auction_services.settle_auction(auction)
        order = Order.objects.get(auction=auction)
        with self.captureOnCommitCallbacks(execute=True):
            pay_order(order, self.buyer)
            mark_handed_over(order, self.breeder)
            confirm_received(order, self.buyer)
        passport.refresh_from_db()
        self.assertEqual(passport.owner, self.buyer)
        self.assertEqual(passport.bred_by, self.breeder)
        self.assertTrue(Alert.objects.filter(account=self.buyer, link=f'/passports/{passport.code}').exists())


class PassportClutchListingTests(PassportTestCase):
    """Each animal of a clutch listing can have its own passport, linked from the clutch table."""

    def setUp(self):
        super().setUp()
        self.post = LiveAnimalPost.objects.create(account=self.breeder, species=self.species, title='Clutch', contact_info='{}')
        self.first = ClutchAnimal.objects.create(post=self.post, label='A', price=Decimal('1000'))
        self.second = ClutchAnimal.objects.create(post=self.post, label='B', position=1, price=Decimal('1200'))
        self.client.force_authenticate(self.breeder)

    def test_each_clutch_animal_links_to_its_own_passport(self):
        response = self.client.post('/api/v1/passports/', {'listing': self.post.pk, 'clutch_animal': self.second.pk}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['listing_info']['clutch_animal'], 'B')
        self.client.force_authenticate(None)
        clutch = self.client.get(f'/api/v1/posts/live-animals/{self.post.pk}/').data['clutch']
        self.assertEqual([animal['passport'] for animal in clutch], [None, response.data['code']])

    def test_the_animal_must_belong_to_the_chosen_listing(self):
        other = LiveAnimalPost.objects.create(account=self.breeder, species=self.species, title='Other', contact_info='{}')
        response = self.client.post('/api/v1/passports/', {'listing': other.pk, 'clutch_animal': self.first.pk}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('clutch_animal', response.data)
        response = self.client.post('/api/v1/passports/', {'clutch_animal': self.first.pk}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_moving_a_passport_to_another_listing_drops_the_animal(self):
        passport = self.passport(live_animal_post=self.post, clutch_animal=self.first)
        other = LiveAnimalPost.objects.create(account=self.breeder, species=self.species, title='Other', contact_info='{}')
        response = self.client.patch(f'/api/v1/passports/{passport.code}/', {'listing': other.pk}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        passport.refresh_from_db()
        self.assertIsNone(passport.clutch_animal)

    def test_marking_an_animal_sold_keeps_its_passport_link(self):
        passport = self.passport(live_animal_post=self.post, clutch_animal=self.first)
        animals = [
            {'id': self.first.pk, 'label': 'A', 'price': '1000', 'status': 'sold', 'passport': 'ignored'},
            {'id': self.second.pk, 'label': 'B', 'price': '1200'},
        ]
        response = self.client.patch(f'/api/v1/posts/live-animals/{self.post.pk}/', {'clutch': animals}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['clutch'][0]['passport'], passport.code)


class CareReminderTests(PassportTestCase):
    def test_keepers_are_reminded_once_when_an_animal_is_due(self):
        from .reminders import send_reminders
        today = timezone.localdate()
        due = self.passport(name='BP-01', feed_every_days=7)
        PassportEntry.objects.create(passport=due, kind='fed', date=today - timedelta(days=8), recorded_by=self.breeder)
        fresh = self.passport(name='BP-02', feed_every_days=7)
        PassportEntry.objects.create(passport=fresh, kind='fed', date=today - timedelta(days=2), recorded_by=self.breeder)
        self.passport(name='BP-03')  # no reminder set

        self.assertEqual(send_reminders(today), 1)
        alert = Alert.objects.get(account=self.breeder)
        self.assertIn('BP-01', alert.text['en']['body'])
        self.assertNotIn('BP-02', alert.text['en']['body'])
        # Same due date: no second reminder tomorrow.
        self.assertEqual(send_reminders(today + timedelta(days=1)), 0)
        # Logged a meal, then due again a week later: reminded again.
        PassportEntry.objects.create(passport=due, kind='fed', date=today, recorded_by=self.breeder)
        self.assertEqual(send_reminders(today + timedelta(days=7)), 1)

    def test_the_keeper_sees_due_dates_and_the_public_does_not(self):
        passport = self.passport(weigh_every_days=30, is_public=True)
        PassportEntry.objects.create(passport=passport, kind='weight', weight_grams=Decimal('120'),
                                     date=timezone.localdate() - timedelta(days=10), recorded_by=self.breeder)
        self.client.force_authenticate(self.breeder)
        data = self.client.get(f'/api/v1/passports/{passport.code}/').data
        self.assertEqual(data['weigh_due'], timezone.localdate() + timedelta(days=20))
        self.assertEqual(data['weigh_every_days'], 30)
        self.client.force_authenticate(None)
        data = self.client.get(f'/api/v1/passports/{passport.code}/').data
        self.assertIsNone(data['weigh_due'])
        self.assertIsNone(data['weigh_every_days'])

    def test_the_keeper_sets_a_rhythm_within_limits(self):
        passport = self.passport()
        self.client.force_authenticate(self.breeder)
        url = f'/api/v1/passports/{passport.code}/'
        self.assertEqual(self.client.patch(url, {'feed_every_days': 10}, format='json').status_code, 200)
        self.assertEqual(self.client.patch(url, {'feed_every_days': 0}, format='json').status_code, 400)


class FamilyTreeTests(PassportTestCase):
    def setUp(self):
        super().setUp()
        self.grandsire = self.passport(name='GS', sex='1.0')
        self.granddam = self.passport(name='GD', sex='0.1')
        self.sire = self.passport(name='Sire', sex='1.0', sire=self.grandsire, dam=self.granddam)
        self.dam = self.passport(name='Dam', sex='0.1', dam_note='Pastel female, imported')
        self.brother = self.passport(name='Brother', sex='1.0', sire=self.sire, dam=self.dam)
        self.sister = self.passport(name='Sister', sex='0.1', sire=self.sire, dam=self.dam)

    def test_the_tree_shows_grandparents_and_text_notes(self):
        tree = self.client.get(f'/api/v1/passports/{self.brother.code}/family/').data
        self.assertEqual(tree['sire']['name'], 'Sire')
        self.assertEqual(tree['sire']['sire']['name'], 'GS')
        self.assertEqual(tree['dam']['sire'], None)
        self.assertEqual(tree['dam']['name'], 'Dam')

    def test_private_ancestors_are_shown_as_private(self):
        Passport.objects.filter(pk=self.grandsire.pk).update(is_public=False)
        tree = self.client.get(f'/api/v1/passports/{self.brother.code}/family/').data
        self.assertEqual(tree['sire']['sire'], {'private': True})

    def relatedness(self, a, b):
        self.client.force_authenticate(self.breeder)
        return self.client.get('/api/v1/passports/relatedness/', {'a': a.code, 'b': b.code}).data

    def test_full_siblings_are_too_close(self):
        result = self.relatedness(self.brother, self.sister)
        self.assertEqual((result['coefficient'], result['level'], result['relation']), (0.25, 'too_close', 'full_siblings'))
        self.assertIn('Sire', [a['name'] for a in result['shared_ancestors']])

    def test_parent_and_offspring_are_too_close(self):
        result = self.relatedness(self.sister, self.sire)
        self.assertEqual((result['coefficient'], result['relation']), (0.25, 'parent'))

    def test_half_siblings_and_unrelated_animals(self):
        half = self.passport(name='Half', sex='0.1', sire=self.sire)
        self.assertEqual(self.relatedness(self.brother, half)['coefficient'], 0.125)
        stranger = self.passport(name='New', sex='0.1')
        result = self.relatedness(self.brother, stranger)
        self.assertEqual((result['coefficient'], result['level']), (0, 'ok'))

    def test_aunt_and_nephew_through_shared_grandparents(self):
        aunt = self.passport(name='Aunt', sex='0.1', sire=self.grandsire, dam=self.granddam)
        self.assertEqual(self.relatedness(self.brother, aunt)['coefficient'], 0.125)

    def test_someone_elses_private_animal_cant_be_checked(self):
        private = self.passport(owner=self.stranger, is_public=False)
        self.client.force_authenticate(self.breeder)
        response = self.client.get('/api/v1/passports/relatedness/', {'a': self.brother.code, 'b': private.code})
        self.assertEqual(response.status_code, 400)
