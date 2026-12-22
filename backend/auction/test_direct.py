"""
Direct auctions: no deposit and no money through us. The winner pays the seller, and sellers are
protected by who may bid (LINE linked, verified phone, strikes, new-bidder limits).
"""
from datetime import timedelta
from decimal import Decimal

from django.core import mail
from django.core.management import call_command
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account
from features.switches import set_enabled
from post.models import LiveAnimalPost, Species
from . import services
from .models import Auction, Bid, BiddingStrike, Deposit, Incident, Order

POLICY = {
    'AUCTION_DEPOSITS_REQUIRED': False, 'BIDDING_STRIKE_LIMIT': 2, 'NEW_BIDDER_PAYMENTS_REQUIRED': 3,
    'NEW_BIDDER_MAX_BID': Decimal('3000'), 'NEW_BIDDER_MAX_ACTIVE_AUCTIONS': 2, 'ORDER_PAYMENT_HOURS': 48,
}


def make_account(username, qualified=True, **fields):
    account = Account.objects.create_user(username=username, email=f'{username}@example.com', password='pass1234', **fields)
    if qualified:
        account.line_user_id = f'U{username}'
        account.phone_number = f'09{abs(hash(username)) % 10 ** 8:08d}'
        account.phone_verified_at = timezone.now()
        account.save()
    return account


@override_settings(**POLICY)
class DirectAuctionTestCase(APITestCase):
    def setUp(self):
        set_enabled('auctions', True)
        self.seller = make_account('seller', qualified=False, account_type='commercial', is_paid_account=True, line_id='seller-line')
        self.buyer = make_account('buyer')
        self.other_buyer = make_account('other_buyer')
        self.species = Species.objects.create(name='Ball Pythons')
        self.listing = self.make_listing('Pied Ball Python')

    def make_listing(self, title):
        return LiveAnimalPost.objects.create(
            account=self.seller, species=self.species, title=title, description='Healthy animal', contact_info='{}',
        )

    def create_auction(self, listing=None, **overrides):
        fields = {
            'seller': self.seller, 'live_animal_post': listing or self.listing, 'payment_mode': Auction.PaymentMode.DIRECT,
            'starting_price': Decimal('1000.00'), 'min_increment': Decimal('100.00'), 'deposit_amount': Decimal('0'),
            'currency': 'TWD', 'starts_at': timezone.now() - timedelta(minutes=1),
            'ends_at': timezone.now() + timedelta(days=3),
        }
        fields.update(overrides)
        return Auction.objects.create(**fields)

    def bid(self, auction, user, amount):
        self.client.force_authenticate(user)
        return self.client.post(reverse('auction-bids', args=[auction.id]), {'amount': amount}, format='json')

    def end(self, auction):
        Auction.objects.filter(pk=auction.pk).update(ends_at=timezone.now() - timedelta(seconds=1))
        services.settle_auction(auction)
        return Order.objects.filter(auction=auction).order_by('-created_at').first()

    def order_action(self, order, user, name, data=None):
        self.client.force_authenticate(user)
        return self.client.post(reverse(f'order-{name}', args=[order.id]), data or {}, format='json')

    def past_deadline(self, order):
        Order.objects.filter(pk=order.pk).update(payment_due_at=timezone.now() - timedelta(minutes=1))


class StartDirectAuctionTests(DirectAuctionTestCase):
    def payload(self, **overrides):
        return {
            'live_animal_post': self.listing.id, 'starting_price': '5000.00', 'min_increment': '100.00',
            'ends_at': (timezone.now() + timedelta(days=3)).isoformat(), **overrides,
        }

    def test_new_auctions_take_no_deposit_and_no_fee(self):
        self.client.force_authenticate(self.seller)
        response = self.client.post(reverse('auction-list'), self.payload(), format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['payment_mode'], 'direct')
        self.assertEqual(response.data['deposit_amount'], '0.00')
        self.assertEqual(Auction.objects.get().fee_rate, Decimal('0'))

    @override_settings(AUCTION_DEPOSITS_REQUIRED=True)
    def test_deposits_required_setting_brings_back_deposit_auctions(self):
        self.client.force_authenticate(self.seller)
        response = self.client.post(reverse('auction-list'), self.payload(), format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['payment_mode'], 'platform')
        self.assertEqual(response.data['deposit_amount'], '500.00')

    def test_buy_now_is_refused(self):
        self.client.force_authenticate(self.seller)
        response = self.client.post(reverse('auction-list'), self.payload(buy_now_price='9000.00'), format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('buy_now_price', response.data)

    def test_payment_mode_cannot_be_chosen_by_the_seller(self):
        self.client.force_authenticate(self.seller)
        response = self.client.post(reverse('auction-list'), self.payload(payment_mode='platform'), format='json')
        self.assertEqual(response.data['payment_mode'], 'direct')

    def test_rules_say_which_mode_new_auctions_use(self):
        response = self.client.get(reverse('auction-rules'))
        self.assertEqual(response.data['payment_mode'], 'direct')
        self.assertEqual(response.data['payment_hours'], 48)


class DirectBiddingTests(DirectAuctionTestCase):
    def test_qualified_bidder_bids_without_a_deposit(self):
        auction = self.create_auction()
        response = self.bid(auction, self.buyer, '1000.00')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(Deposit.objects.count(), 0)
        self.assertIsNone(auction.bids.get().deposit)

    def test_deposit_endpoint_is_refused(self):
        auction = self.create_auction()
        self.client.force_authenticate(self.buyer)
        response = self.client.post(reverse('auction-deposit', args=[auction.id]))
        self.assertEqual(response.status_code, 400)
        self.assertEqual(Deposit.objects.count(), 0)

    def test_bidding_needs_line_login(self):
        auction = self.create_auction()
        Account.objects.filter(pk=self.buyer.pk).update(line_user_id=None)
        self.buyer.refresh_from_db()
        response = self.bid(auction, self.buyer, '1000.00')
        self.assertEqual(response.status_code, 400)
        self.assertIn('LINE', response.data['detail'])

    def test_bidding_needs_a_verified_phone(self):
        auction = self.create_auction()
        Account.objects.filter(pk=self.buyer.pk).update(phone_verified_at=None)
        self.buyer.refresh_from_db()
        response = self.bid(auction, self.buyer, '1000.00')
        self.assertEqual(response.status_code, 400)
        self.assertIn('phone', response.data['detail'])

    def test_one_strike_still_bids_two_strikes_block(self):
        auction = self.create_auction()
        BiddingStrike.objects.create(account=self.buyer)
        self.assertEqual(self.bid(auction, self.buyer, '1000.00').status_code, 201)
        BiddingStrike.objects.create(account=self.buyer)
        response = self.bid(auction, self.buyer, '1100.00')
        self.assertEqual(response.status_code, 400)
        self.assertIn('2', response.data['detail'])

    def test_cleared_strikes_no_longer_count(self):
        auction = self.create_auction()
        BiddingStrike.objects.create(account=self.buyer)
        BiddingStrike.objects.create(account=self.buyer, cleared_at=timezone.now())
        self.assertEqual(self.bid(auction, self.buyer, '1000.00').status_code, 201)

    def test_new_bidders_have_a_maximum_bid(self):
        auction = self.create_auction()
        self.assertEqual(self.bid(auction, self.buyer, '3000.00').status_code, 201)
        response = self.bid(auction, self.other_buyer, '3100.00')
        self.assertEqual(response.status_code, 400)
        self.assertIn('3,000', response.data['detail'])

    def test_new_bidders_can_be_in_only_a_few_auctions_at_once(self):
        auctions = [self.create_auction(self.make_listing(f'Python {index}')) for index in range(3)]
        self.assertEqual(self.bid(auctions[0], self.buyer, '1000.00').status_code, 201)
        self.assertEqual(self.bid(auctions[1], self.buyer, '1000.00').status_code, 201)
        self.assertEqual(self.bid(auctions[2], self.buyer, '1000.00').status_code, 400)
        # Raising a bid in an auction they're already in is fine.
        self.assertEqual(self.bid(auctions[0], self.buyer, '1200.00').status_code, 201)

    def test_deposit_auctions_do_not_count_toward_the_limit(self):
        deposit_auction = self.create_auction(
            self.make_listing('Deposit python'), payment_mode=Auction.PaymentMode.PLATFORM, deposit_amount=Decimal('100'),
        )
        Bid.objects.create(auction=deposit_auction, bidder=self.buyer, amount=Decimal('1000'))
        self.assertEqual(services.active_commitments(self.buyer), 0)

    def test_limits_lift_after_enough_completed_purchases(self):
        for index in range(3):
            done = self.create_auction(self.make_listing(f'Sold {index}'), status=Auction.Status.ENDED)
            Order.objects.create(
                auction=done, buyer=self.buyer, source=Order.Source.BID, status=Order.Status.COMPLETED,
                price=Decimal('1000'), currency='TWD',
            )
        auction = self.create_auction()
        self.assertEqual(self.bid(auction, self.buyer, '8000.00').status_code, 201)

    def test_bidding_status_lists_what_is_missing(self):
        Account.objects.filter(pk=self.buyer.pk).update(phone_verified_at=None)
        self.buyer.refresh_from_db()
        BiddingStrike.objects.create(account=self.buyer)
        self.client.force_authenticate(self.buyer)
        data = self.client.get(reverse('auction-bidding-status')).data
        self.assertTrue(data['line_linked'])
        self.assertFalse(data['phone_verified'])
        self.assertEqual(data['strikes'], 1)
        self.assertEqual(data['strike_limit'], 2)
        self.assertFalse(data['blocked'])
        self.assertTrue(data['new_bidder'])
        self.assertEqual(data['max_bid'], '3000')
        self.assertEqual(data['max_active_auctions'], 2)

    def test_bidding_status_needs_sign_in(self):
        self.assertIn(self.client.get(reverse('auction-bidding-status')).status_code, (401, 403))

    def test_deposit_auctions_still_need_a_deposit(self):
        auction = self.create_auction(payment_mode=Auction.PaymentMode.PLATFORM, deposit_amount=Decimal('100'))
        response = self.bid(auction, self.buyer, '1000.00')
        self.assertEqual(response.status_code, 400)
        self.assertIn('deposit', response.data['detail'])


class DirectOrderTests(DirectAuctionTestCase):
    def won_order(self):
        auction = self.create_auction()
        self.bid(auction, self.other_buyer, '1000.00')
        self.bid(auction, self.buyer, '1200.00')
        mail.outbox.clear()
        with self.captureOnCommitCallbacks(execute=True):
            order = self.end(auction)
        return order

    def test_winner_owes_the_seller_and_both_get_contact_details(self):
        order = self.won_order()
        self.assertEqual(order.status, Order.Status.AWAITING_PAYMENT)
        self.assertEqual(order.balance, Decimal('1200.00'))
        self.assertIsNone(order.deposit)
        self.client.force_authenticate(self.buyer)
        data = self.client.get(reverse('order-detail', args=[order.id])).data
        self.assertEqual(data['payment_mode'], 'direct')
        self.assertEqual(data['counterpart']['line'], 'seller-line')
        self.assertIsNone(data['buyer_strikes'])
        buyer_mail = next(message for message in mail.outbox if message.to == ['buyer@example.com'])
        self.assertIn('pay them directly', buyer_mail.body)
        self.assertNotIn('Never send money directly', buyer_mail.body)

    def test_seller_sees_the_buyers_strikes(self):
        order = self.won_order()
        BiddingStrike.objects.create(account=self.buyer)
        self.client.force_authenticate(self.seller)
        self.assertEqual(self.client.get(reverse('order-detail', args=[order.id])).data['buyer_strikes'], 1)

    def test_paying_through_the_site_is_refused(self):
        order = self.won_order()
        response = self.order_action(order, self.buyer, 'pay')
        self.assertEqual(response.status_code, 400)

    def test_seller_marks_payment_received_and_the_sale_completes(self):
        order = self.won_order()
        self.assertEqual(self.order_action(order, self.buyer, 'payment-received').status_code, 400)
        response = self.order_action(order, self.seller, 'payment-received')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['status'], 'completed')
        self.listing.refresh_from_db()
        self.assertEqual(self.listing.status, LiveAnimalPost.Status.SOLD)
        self.assertEqual(services.completed_purchases(self.buyer), 1)
        # The finished sale no longer blocks deleting the listing: no money was ever held.
        self.client.force_authenticate(self.seller)
        self.assertEqual(self.client.delete(reverse('live-animal-detail', args=[self.listing.id])).status_code, 204)

    def test_strangers_cannot_settle_the_order(self):
        order = self.won_order()
        stranger = make_account('stranger')
        for name in ('payment-received', 'report-non-payment', 'accept'):
            self.assertEqual(self.order_action(order, stranger, name).status_code, 404)

    def test_non_payment_cannot_be_reported_before_the_deadline(self):
        order = self.won_order()
        response = self.order_action(order, self.seller, 'report-non-payment')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(BiddingStrike.objects.count(), 0)

    def test_missed_deadline_alone_does_not_cancel_a_direct_sale(self):
        order = self.won_order()
        self.past_deadline(order)
        call_command('process_orders')
        order.refresh_from_db()
        self.assertEqual(order.status, Order.Status.AWAITING_PAYMENT)

    def test_reporting_non_payment_gives_a_strike_shown_on_the_profile(self):
        order = self.won_order()
        self.past_deadline(order)
        self.assertEqual(self.order_action(order, self.buyer, 'report-non-payment').status_code, 400)
        mail.outbox.clear()
        with self.captureOnCommitCallbacks(execute=True):
            response = self.order_action(order, self.seller, 'report-non-payment')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['status'], 'buyer_defaulted')
        self.assertEqual(BiddingStrike.active_count(self.buyer), 1)
        self.assertTrue(Incident.objects.filter(account=self.buyer, kind=Incident.Kind.WINNER_DEFAULTED).exists())
        buyer_mail = next(message for message in mail.outbox if message.to == ['buyer@example.com'])
        self.assertIn('1 of 2', buyer_mail.body)

        # The strike count is public on their profile (once they have one) and private on their own.
        LiveAnimalPost.objects.create(account=self.buyer, species=self.species, title='Corn snake', description='x', contact_info='{}')
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(reverse('seller-profile', args=[self.buyer.id])).data['bidding_strikes'], 1)
        self.client.force_authenticate(self.buyer)
        self.assertEqual(self.client.get(reverse('profile')).data['bidding_strikes'], 1)
        # Reporting twice doesn't add a second strike.
        self.assertEqual(self.order_action(order, self.seller, 'report-non-payment').status_code, 400)
        self.assertEqual(BiddingStrike.active_count(self.buyer), 1)

    def test_runner_up_accepts_with_one_tap(self):
        order = self.won_order()
        self.past_deadline(order)
        self.order_action(order, self.seller, 'report-non-payment')
        self.client.force_authenticate(self.seller)
        detail = self.client.get(reverse('order-detail', args=[order.id])).data
        self.assertEqual(detail['runner_up_amount'], '1000.00')
        with self.captureOnCommitCallbacks(execute=True):
            response = self.order_action(order, self.seller, 'runner-up', {'offer': True})
        self.assertEqual(response.status_code, 200, response.data)
        offer = Order.objects.get(pk=response.data['id'])
        self.assertEqual(offer.status, Order.Status.OFFERED)
        self.assertEqual(offer.buyer, self.other_buyer)
        offer_mail = next(message for message in mail.outbox if message.to == ['other_buyer@example.com'])
        self.assertIn('accept the offer', offer_mail.body)

        self.assertEqual(self.order_action(offer, self.seller, 'accept').status_code, 400)
        mail.outbox.clear()
        with self.captureOnCommitCallbacks(execute=True):
            response = self.order_action(offer, self.other_buyer, 'accept')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['status'], 'awaiting_payment')
        offer.refresh_from_db()
        self.assertGreater(offer.payment_due_at, timezone.now() + timedelta(hours=47))
        self.assertEqual(response.data['counterpart']['line'], 'seller-line')
        self.assertEqual({message.to[0] for message in mail.outbox}, {'other_buyer@example.com', 'seller@example.com'})

        # It's then settled like a winning bid.
        response = self.order_action(offer, self.seller, 'payment-received')
        self.assertEqual(response.data['status'], 'completed')

    def test_runner_up_skips_blocked_bidders_and_earlier_buyers(self):
        auction = self.create_auction()
        third = make_account('third')
        self.bid(auction, third, '1000.00')
        self.bid(auction, self.other_buyer, '1100.00')
        self.bid(auction, self.buyer, '1200.00')
        order = self.end(auction)
        BiddingStrike.objects.create(account=self.other_buyer)
        BiddingStrike.objects.create(account=self.other_buyer)
        self.past_deadline(order)
        self.order_action(order, self.seller, 'report-non-payment')
        offer = Order.objects.get(pk=self.order_action(order, self.seller, 'runner-up', {'offer': True}).data['id'])
        self.assertEqual(offer.buyer, third)
        # If they don't pay either, nobody is left: the earlier winner isn't offered it again.
        self.order_action(offer, third, 'accept')
        self.past_deadline(offer)
        self.order_action(offer, self.seller, 'report-non-payment')
        response = self.order_action(offer, self.seller, 'runner-up', {'offer': True})
        self.assertEqual(response.status_code, 400)

    def test_blocked_runner_up_cannot_accept(self):
        order = self.won_order()
        self.past_deadline(order)
        self.order_action(order, self.seller, 'report-non-payment')
        offer = Order.objects.get(pk=self.order_action(order, self.seller, 'runner-up', {'offer': True}).data['id'])
        BiddingStrike.objects.create(account=self.other_buyer)
        BiddingStrike.objects.create(account=self.other_buyer)
        self.assertEqual(self.order_action(offer, self.other_buyer, 'accept').status_code, 400)

    def test_unpaid_win_counts_toward_the_new_bidder_auction_limit(self):
        self.won_order()  # won, not paid yet
        first = self.create_auction(self.make_listing('Python A'))
        second = self.create_auction(self.make_listing('Python B'))
        self.assertEqual(self.bid(first, self.buyer, '1000.00').status_code, 201)
        self.assertEqual(self.bid(second, self.buyer, '1000.00').status_code, 400)
