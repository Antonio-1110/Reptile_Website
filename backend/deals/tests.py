import json
from datetime import timedelta
from decimal import Decimal

from django.test import override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account, Block, Review
from alerts.models import Alert
from common.test_access import private_keys_in
from passports.models import Passport
from post.models import ClutchAnimal, ContactRequest, EquipmentPost, LiveAnimalPost, Species
from staff.models import Expo

from . import services
from .models import BuyerReview, Deal, ListingQuestion, Offer

SELLER_SECRETS = ['seller@example.com', '0912345678', 'seller-line', '@seller_ig']


class DealTestCase(APITestCase):
    def setUp(self):
        self.seller = self.make_account('seller', phone_number='0912345678', line_id='seller-line', instagram='@seller_ig')
        self.buyer = self.make_account('buyer', phone_number='0987654321')
        self.other_buyer = self.make_account('other')
        self.stranger = self.make_account('stranger')
        self.species = Species.objects.create(name='Leopard Geckos')
        self.listing = LiveAnimalPost.objects.create(
            account=self.seller, species=self.species, title='Tangerine gecko', price=Decimal('3000'),
            contact_info='{}', guide_notes='Crickets every other day.',
        )

    @staticmethod
    def make_account(username, **fields):
        return Account.objects.create_user(username=username, email=f'{username}@example.com', password='pass12345', **fields)

    def as_user(self, user):
        self.client.force_authenticate(user)

    def offer(self, amount='2500', user=None, **extra):
        self.as_user(user or self.buyer)
        return self.client.post('/api/v1/offers/', {
            'listing_type': 'live_animal', 'listing_id': self.listing.pk, 'amount': amount, **extra,
        }, format='json')

    def accepted_deal(self):
        offer_id = self.offer().data['id']
        self.as_user(self.seller)
        response = self.client.post(f'/api/v1/offers/{offer_id}/accept/', {}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        return Deal.objects.get(pk=response.data['deal_id'])


class OfferTests(DealTestCase):
    def test_buyer_makes_an_offer_and_the_seller_is_alerted(self):
        with self.captureOnCommitCallbacks(execute=True):
            response = self.offer()
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['status'], 'pending')
        self.assertEqual(response.data['turn'], 'seller')
        self.assertTrue(Alert.objects.filter(account=self.seller).exists())

    def test_offers_refuse_contact_details_so_they_cannot_be_used_to_swap_numbers(self):
        response = self.offer(message='call me 0912-345-678')
        self.assertEqual(response.status_code, 400)
        self.assertIn('message', response.data)

    def test_seller_cannot_offer_on_their_own_listing(self):
        self.assertEqual(self.offer(user=self.seller).status_code, 400)

    def test_a_blocked_buyer_cannot_make_an_offer(self):
        Block.objects.create(blocker=self.seller, blocked=self.buyer)
        self.assertEqual(self.offer().status_code, 403)

    def test_one_waiting_offer_per_buyer_and_listing(self):
        self.offer()
        self.assertEqual(self.offer('2600').status_code, 400)

    @override_settings(OFFER_MAX_OPEN=1)
    def test_buyers_have_a_limit_on_waiting_offers(self):
        self.offer()
        other = LiveAnimalPost.objects.create(account=self.seller, species=self.species, title='Other', contact_info='{}')
        response = self.client.post('/api/v1/offers/', {'listing_type': 'live_animal', 'listing_id': other.pk, 'amount': '10'}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_counter_offers_take_turns(self):
        offer_id = self.offer().data['id']
        # The buyer can't answer their own offer.
        self.assertEqual(self.client.post(f'/api/v1/offers/{offer_id}/accept/', {}, format='json').status_code, 400)
        self.as_user(self.seller)
        response = self.client.post(f'/api/v1/offers/{offer_id}/counter/', {'amount': '2800'}, format='json')
        self.assertEqual(response.data['turn'], 'buyer')
        self.assertEqual(response.data['amount'], '2800.00')
        self.as_user(self.buyer)
        response = self.client.post(f'/api/v1/offers/{offer_id}/accept/', {}, format='json')
        self.assertEqual(response.data['status'], 'accepted')
        deal = Deal.objects.get(pk=response.data['deal_id'])
        self.assertEqual(deal.price, Decimal('2800.00'))

    def test_accepting_reserves_the_listing(self):
        deal = self.accepted_deal()
        self.listing.refresh_from_db()
        self.assertEqual(self.listing.status, 'reserved')
        self.assertEqual(deal.care_notes, 'Crickets every other day.')

    def test_a_reserved_listing_cannot_be_reserved_twice(self):
        self.offer(user=self.other_buyer)
        self.accepted_deal()
        other_offer = Offer.objects.get(buyer=self.other_buyer)
        self.as_user(self.seller)
        response = self.client.post(f'/api/v1/offers/{other_offer.pk}/accept/', {}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_strangers_cannot_see_or_answer_an_offer(self):
        offer_id = self.offer().data['id']
        self.as_user(self.stranger)
        self.assertEqual(self.client.get(f'/api/v1/offers/{offer_id}/').status_code, 404)
        self.assertEqual(self.client.post(f'/api/v1/offers/{offer_id}/accept/', {}, format='json').status_code, 404)

    def test_buyer_can_withdraw_but_seller_cannot(self):
        offer_id = self.offer().data['id']
        self.as_user(self.seller)
        self.assertEqual(self.client.post(f'/api/v1/offers/{offer_id}/withdraw/', {}, format='json').status_code, 403)
        self.as_user(self.buyer)
        self.assertEqual(self.client.post(f'/api/v1/offers/{offer_id}/withdraw/', {}, format='json').data['status'], 'withdrawn')

    def test_unanswered_offers_expire(self):
        offer_id = self.offer().data['id']
        Offer.objects.filter(pk=offer_id).update(expires_at=timezone.now() - timedelta(minutes=1))
        self.as_user(self.seller)
        self.assertEqual(self.client.post(f'/api/v1/offers/{offer_id}/accept/', {}, format='json').status_code, 400)
        self.assertEqual(Offer.objects.get(pk=offer_id).status, 'expired')

    def test_rehoming_animals_take_no_offers(self):
        self.listing.is_rehoming, self.listing.price = True, 0
        self.listing.save()
        self.assertEqual(self.offer().status_code, 400)

    def test_offer_shows_the_buyers_record_but_no_contact_details(self):
        offer_id = self.offer().data['id']
        self.as_user(self.seller)
        response = self.client.get(f'/api/v1/offers/{offer_id}/')
        self.assertEqual(response.data['buyer']['username'], 'buyer')
        self.assertIn('no_shows', response.data['buyer'])
        self.assertNotIn('0987654321', json.dumps(response.data, default=str))


class ClutchOfferTests(DealTestCase):
    def test_an_offer_on_a_clutch_reserves_only_that_animal(self):
        first = ClutchAnimal.objects.create(post=self.listing, label='A', price=Decimal('3000'))
        ClutchAnimal.objects.create(post=self.listing, label='B', price=Decimal('3500'), position=1)
        self.assertEqual(self.offer().status_code, 400)  # must name the animal
        offer_id = self.offer(clutch_animal=first.pk).data['id']
        self.as_user(self.seller)
        self.client.post(f'/api/v1/offers/{offer_id}/accept/', {}, format='json')
        first.refresh_from_db()
        self.listing.refresh_from_db()
        self.assertEqual(first.status, 'reserved')
        self.assertEqual(self.listing.status, 'available')  # B is still for sale


class SwapTests(DealTestCase):
    def test_swaps_only_when_the_seller_is_open_to_trades(self):
        response = self.offer(amount=None, kind='swap', swap_description='A female Tremper albino')
        self.assertEqual(response.status_code, 400)
        self.listing.open_to_trades = True
        self.listing.save()
        response = self.offer(amount=None, kind='swap', swap_description='A female Tremper albino')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['kind'], 'swap')

    def test_trade_wants_are_public_so_contact_details_are_refused(self):
        self.as_user(self.seller)
        response = self.client.patch(f'/api/v1/posts/live-animals/{self.listing.pk}/', {
            'open_to_trades': True, 'trade_wants': 'Adult females, LINE: gecko88',
        }, format='json')
        self.assertEqual(response.status_code, 400)
        response = self.client.patch(f'/api/v1/posts/live-animals/{self.listing.pk}/', {
            'open_to_trades': True, 'trade_wants': 'Adult females',
        }, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.client.force_authenticate(None)
        response = self.client.get('/api/v1/posts/live-animals/?trades=true')
        self.assertEqual([item['id'] for item in response.data['results']], [self.listing.pk])


class DealTests(DealTestCase):
    def test_both_sides_see_each_others_contact_details_only_on_the_deal(self):
        deal = self.accepted_deal()
        self.as_user(self.buyer)
        response = self.client.get(f'/api/v1/deals/{deal.pk}/')
        self.assertEqual(response.data['counterpart']['contact']['phone'], '0912345678')
        self.as_user(self.seller)
        response = self.client.get(f'/api/v1/deals/{deal.pk}/')
        self.assertEqual(response.data['counterpart']['contact']['phone'], '0987654321')
        self.as_user(self.stranger)
        self.assertEqual(self.client.get(f'/api/v1/deals/{deal.pk}/').status_code, 404)

    def test_contact_details_are_withdrawn_when_the_deal_is_cancelled(self):
        deal = self.accepted_deal()
        self.as_user(self.buyer)
        response = self.client.post(f'/api/v1/deals/{deal.pk}/cancel/', {'cancel_reason': 'changed_mind'}, format='json')
        self.assertEqual(response.data['status'], 'cancelled')
        self.assertNotIn('contact', response.data['counterpart'])
        self.listing.refresh_from_db()
        self.assertEqual(self.listing.status, 'available')

    def test_reservations_run_out_and_put_the_listing_back_on_sale(self):
        deal = self.accepted_deal()
        Deal.objects.filter(pk=deal.pk).update(reserved_until=timezone.now() - timedelta(minutes=1))
        self.assertEqual(services.expire_due(), 1)
        deal.refresh_from_db()
        self.listing.refresh_from_db()
        self.assertEqual(deal.status, 'expired')
        self.assertEqual(self.listing.status, 'available')

    def test_seller_can_extend_a_reservation_once(self):
        deal = self.accepted_deal()
        self.as_user(self.buyer)
        self.assertEqual(self.client.post(f'/api/v1/deals/{deal.pk}/extend/').status_code, 403)
        self.as_user(self.seller)
        self.assertEqual(self.client.post(f'/api/v1/deals/{deal.pk}/extend/').status_code, 200)
        self.assertEqual(self.client.post(f'/api/v1/deals/{deal.pk}/extend/').status_code, 400)

    def test_seller_reserves_for_someone_who_sent_an_inquiry(self):
        inquiry = ContactRequest.objects.create(requester=self.buyer, live_animal_post=self.listing)
        self.as_user(self.stranger)
        self.assertEqual(self.client.post('/api/v1/deals/', {'inquiry': inquiry.pk}, format='json').status_code, 400)
        self.as_user(self.seller)
        response = self.client.post('/api/v1/deals/', {'inquiry': inquiry.pk, 'price': '2900'}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['counterpart']['username'], 'buyer')

    def test_meetup_is_proposed_by_one_side_and_confirmed_by_the_other(self):
        deal = self.accepted_deal()
        expo = Expo.objects.create(name_en='Taipei Reptile Expo', starts_on=timezone.localdate() + timedelta(days=5))
        at = (timezone.now() + timedelta(days=5)).isoformat()
        self.as_user(self.seller)
        response = self.client.post(f'/api/v1/deals/{deal.pk}/meetup/', {'meetup_at': at, 'meetup_expo': expo.pk}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(self.client.post(f'/api/v1/deals/{deal.pk}/meetup/confirm/').status_code, 400)
        self.as_user(self.buyer)
        response = self.client.post(f'/api/v1/deals/{deal.pk}/meetup/confirm/')
        self.assertIsNotNone(response.data['meetup_confirmed_at'])

    def test_meetups_must_be_in_the_future(self):
        deal = self.accepted_deal()
        at = (timezone.now() - timedelta(hours=1)).isoformat()
        response = self.client.post(f'/api/v1/deals/{deal.pk}/meetup/', {'meetup_at': at, 'meetup_place': 'MRT exit 2'}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_handover_completes_when_both_confirm_and_marks_the_listing_sold(self):
        passport = Passport.objects.create(owner=self.seller, bred_by=self.seller, live_animal_post=self.listing)
        deal = self.accepted_deal()
        self.as_user(self.seller)
        self.client.post(f'/api/v1/deals/{deal.pk}/guarantee/', {'health_guarantee_days': 7}, format='json')
        response = self.client.post(f'/api/v1/deals/{deal.pk}/handover/', {'checks': ['alert', 'feeding', 'bogus']}, format='json')
        self.assertEqual(response.data['seller_checks'], ['alert', 'feeding'])
        self.assertEqual(response.data['status'], 'reserved')
        self.as_user(self.buyer)
        response = self.client.post(f'/api/v1/deals/{deal.pk}/handover/', {'checks': ['alert'], 'note': 'Small stuck shed on toe'}, format='json')
        self.assertEqual(response.data['status'], 'completed')
        self.assertIsNotNone(response.data['guarantee_until'])
        self.listing.refresh_from_db()
        passport.refresh_from_db()
        self.assertEqual(self.listing.status, 'sold')
        self.assertEqual(passport.owner, self.buyer)
        # The guarantee can't change after the buyer confirmed.
        self.as_user(self.seller)
        self.assertEqual(self.client.post(f'/api/v1/deals/{deal.pk}/guarantee/', {'health_guarantee_days': 0}, format='json').status_code, 400)

    def test_other_waiting_offers_close_when_the_animal_is_handed_over(self):
        self.offer(user=self.other_buyer)
        deal = self.accepted_deal()
        for user in (self.seller, self.buyer):
            self.as_user(user)
            self.client.post(f'/api/v1/deals/{deal.pk}/handover/', {'checks': []}, format='json')
        self.assertEqual(Offer.objects.get(buyer=self.other_buyer).status, 'declined')

    def test_new_owner_keeps_the_care_notes_and_can_send_updates(self):
        deal = self.accepted_deal()
        self.as_user(self.seller)
        self.client.patch(f'/api/v1/deals/{deal.pk}/care-notes/', {'care_notes': 'Mist on Sundays'}, format='json')
        for user in (self.seller, self.buyer):
            self.as_user(user)
            self.client.post(f'/api/v1/deals/{deal.pk}/handover/', {'checks': []}, format='json')
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(f'/api/v1/deals/{deal.pk}/messages/', {'text': 'Ate two crickets today!'}, format='json')
        self.assertEqual(response.status_code, 201)
        self.as_user(self.seller)
        messages = self.client.get(f'/api/v1/deals/{deal.pk}/messages/').data
        self.assertEqual(messages[0]['text'], 'Ate two crickets today!')
        self.assertEqual(self.client.get(f'/api/v1/deals/{deal.pk}/').data['care_notes'], 'Mist on Sundays')
        self.assertTrue(Alert.objects.filter(account=self.seller, link=f'/deals/{deal.pk}').exists())

    def test_summary_counts_what_needs_attention(self):
        self.offer()
        self.as_user(self.seller)
        self.assertEqual(self.client.get('/api/v1/deals/summary/').data['offers_waiting'], 1)


class QuestionTests(DealTestCase):
    def questions(self, user=None):
        self.client.force_authenticate(user)
        return self.client.get(f'/api/v1/questions/?listing_type=live_animal&listing_id={self.listing.pk}').data

    def ask(self, text='Is it eating well?'):
        self.as_user(self.buyer)
        return self.client.post('/api/v1/questions/', {'listing_type': 'live_animal', 'listing_id': self.listing.pk, 'question': text}, format='json')

    def test_answered_questions_are_public_and_unanswered_ones_are_not(self):
        question_id = self.ask().data['id']
        self.assertEqual(self.questions(), [])
        self.assertEqual(len(self.questions(self.buyer)), 1)  # the asker sees their own
        self.assertEqual(len(self.questions(self.seller)), 1)
        self.as_user(self.seller)
        self.client.post(f'/api/v1/questions/{question_id}/answer/', {'answer': 'Yes, crickets.'}, format='json')
        public = self.questions()
        self.assertEqual(public[0]['answer'], 'Yes, crickets.')
        self.assertEqual(private_keys_in(public), [])

    def test_questions_and_answers_refuse_contact_details(self):
        self.assertEqual(self.ask('Can you message me at buyer@example.com').status_code, 400)
        question_id = self.ask().data['id']
        self.as_user(self.seller)
        response = self.client.post(f'/api/v1/questions/{question_id}/answer/', {'answer': 'Add my line id: seller-line'}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_only_the_seller_answers_or_hides(self):
        question_id = self.ask().data['id']
        self.as_user(self.buyer)
        self.assertEqual(self.client.post(f'/api/v1/questions/{question_id}/answer/', {'answer': 'x y z'}, format='json').status_code, 403)
        self.as_user(self.stranger)
        self.assertEqual(self.client.post(f'/api/v1/questions/{question_id}/hide/').status_code, 404)

    def test_seller_cannot_ask_on_their_own_listing(self):
        self.as_user(self.seller)
        response = self.client.post('/api/v1/questions/', {'listing_type': 'live_animal', 'listing_id': self.listing.pk, 'question': 'Hello?'}, format='json')
        self.assertEqual(response.status_code, 400)

    @override_settings(LISTING_QUESTIONS_PER_DAY=1)
    def test_questions_per_day_are_limited(self):
        self.ask()
        self.assertEqual(self.ask('Another question?').status_code, 400)

    def test_hidden_listings_have_no_public_questions(self):
        ListingQuestion.objects.create(asker=self.buyer, live_animal_post=self.listing, question='Q?', answer='A', answered_at=timezone.now())
        self.listing.is_hidden = True
        self.listing.save()
        self.client.force_authenticate(None)
        response = self.client.get(f'/api/v1/questions/?listing_type=live_animal&listing_id={self.listing.pk}')
        self.assertEqual(response.status_code, 400)


class BuyerReviewTests(DealTestCase):
    def test_seller_reviews_a_no_show_buyer_after_a_deal(self):
        self.as_user(self.seller)
        self.assertEqual(self.client.post(f'/api/v1/buyers/{self.buyer.pk}/reviews/', {'rating': 1}, format='json').status_code, 403)
        deal = self.accepted_deal()
        self.as_user(self.seller)
        self.client.post(f'/api/v1/deals/{deal.pk}/cancel/', {'cancel_reason': 'no_show'}, format='json')
        response = self.client.post(f'/api/v1/buyers/{self.buyer.pk}/reviews/', {'rating': 1, 'no_show': True, 'comment': 'Never came'}, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.client.force_authenticate(None)
        public = self.client.get(f'/api/v1/buyers/{self.buyer.pk}/reviews/').data
        self.assertEqual(public['no_shows'], 1)
        self.assertEqual(public['rating'], 1.0)
        self.assertEqual(private_keys_in(public), [])

    def test_buyer_review_comments_refuse_contact_details(self):
        self.accepted_deal()
        self.as_user(self.seller)
        response = self.client.post(f'/api/v1/buyers/{self.buyer.pk}/reviews/', {'rating': 5, 'comment': 'Great, ig: buyer_gecko'}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_a_completed_deal_lets_the_buyer_review_the_seller(self):
        equipment = EquipmentPost.objects.create(account=self.seller, title='Heat mat', contact_info='{}')
        inquiry_free_buyer = self.other_buyer
        services.reserve_for_inquiry(self.seller, ContactRequest(requester=inquiry_free_buyer, equipment_post=equipment))
        ContactRequest.objects.all().delete()
        deal = Deal.objects.get(buyer=inquiry_free_buyer)
        self.as_user(inquiry_free_buyer)
        self.assertEqual(self.client.post(f'/api/v1/sellers/{self.seller.pk}/reviews/', {'rating': 5}, format='json').status_code, 403)
        for user in (self.seller, inquiry_free_buyer):
            self.as_user(user)
            self.client.post(f'/api/v1/deals/{deal.pk}/handover/', {'checks': []}, format='json')
        self.as_user(inquiry_free_buyer)
        response = self.client.post(f'/api/v1/sellers/{self.seller.pk}/reviews/', {'rating': 5}, format='json')
        self.assertIn(response.status_code, (200, 201), response.data)
        self.assertTrue(Review.objects.filter(reviewer=inquiry_free_buyer).exists())
        self.assertFalse(BuyerReview.objects.exists())


class ExpoPickupTests(DealTestCase):
    def setUp(self):
        super().setUp()
        self.expo = Expo.objects.create(name_en='Taichung Reptile Expo', starts_on=timezone.localdate() + timedelta(days=12))

    def bring(self, user=None, expo=None):
        self.as_user(user or self.seller)
        return self.client.post('/api/v1/expo-pickups/', {
            'expo': (expo or self.expo).pk, 'listing_type': 'live_animal', 'listing_id': self.listing.pk,
        }, format='json')

    def test_a_seller_brings_a_listing_and_buyers_see_it_without_contact_details(self):
        self.assertEqual(self.bring().status_code, 201)
        self.as_user(None)
        response = self.client.get('/api/v1/expo-pickups/', {'expo': self.expo.pk})
        self.assertEqual([row['listing']['title'] for row in response.data], ['Tangerine gecko'])
        self.assertEqual(private_keys_in(response.data), [])
        for secret in SELLER_SECRETS:
            self.assertNotIn(secret, json.dumps(response.data, default=str))

    def test_only_the_seller_brings_their_listing_and_only_to_upcoming_expos(self):
        self.assertEqual(self.bring(user=self.buyer).status_code, 403)
        past = Expo.objects.create(name_en='Old expo', starts_on=timezone.localdate() - timedelta(days=30))
        self.assertEqual(self.bring(expo=past).status_code, 400)

    def test_an_accepted_pickup_offer_books_the_hand_over_at_the_expo(self):
        self.bring()
        response = self.offer(amount='3000', pickup_expo=self.expo.pk)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['pickup_expo']['id'], self.expo.pk)
        self.as_user(self.seller)
        deal_id = self.client.post(f'/api/v1/offers/{response.data["id"]}/accept/', {}, format='json').data['deal_id']
        deal = Deal.objects.get(pk=deal_id)
        self.assertEqual(deal.meetup_expo, self.expo)
        self.assertIsNotNone(deal.meetup_confirmed_at)

    def test_buyers_cant_pick_an_expo_the_seller_isnt_bringing_it_to(self):
        response = self.offer(amount='3000', pickup_expo=self.expo.pk)
        self.assertEqual(response.status_code, 400)

    def test_the_seller_takes_it_off_again(self):
        pickup_id = self.bring().data['id']
        self.as_user(self.buyer)
        self.assertEqual(self.client.delete(f'/api/v1/expo-pickups/{pickup_id}/').status_code, 404)
        self.as_user(self.seller)
        self.assertEqual(self.client.delete(f'/api/v1/expo-pickups/{pickup_id}/').status_code, 204)
