from datetime import timedelta
from decimal import Decimal

from django.core.management import call_command
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone

from alerts.models import Alert

from . import services, shill
from .models import Auction, AuctionWatch, Bid, MaxBid, ShillFlag
from .tests import INSTANT, AuctionTestCase, make_account


@override_settings(AUCTION_PAYMENT_GATEWAY=INSTANT)
class MaxBidTests(AuctionTestCase):
    def setUp(self):
        super().setUp()
        self.auction = self.create_auction()
        for user in (self.buyer, self.other_buyer):
            services.confirm_deposit(services.request_deposit(self.auction, user)[0])

    def place(self, user, amount, max_amount=None):
        self.client.force_authenticate(user)
        payload = {'amount': amount} if max_amount is None else {'amount': amount, 'max_amount': max_amount}
        return self.client.post(reverse('auction-bids', args=[self.auction.id]), payload, format='json')

    def test_a_maximum_answers_a_lower_bid_by_one_increment(self):
        self.place(self.buyer, '5000', max_amount='8000')
        response = self.place(self.other_buyer, '6000')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['auction']['current_price'], '6100.00')
        self.assertFalse(response.data['auction']['is_leading'])
        top = self.auction.highest_bid
        self.assertEqual((top.bidder, top.amount, top.is_automatic), (self.buyer, Decimal('6100.00'), True))

    def test_a_higher_maximum_takes_the_lead_one_increment_over_the_old_one(self):
        self.place(self.buyer, '5000', max_amount='8000')
        self.place(self.other_buyer, '5100', max_amount='9000')
        top = self.auction.highest_bid
        self.assertEqual((top.bidder, top.amount), (self.other_buyer, Decimal('8100.00')))

    def test_equal_maximums_go_to_whoever_set_theirs_first(self):
        self.place(self.buyer, '5000', max_amount='8000')
        self.place(self.other_buyer, '5100', max_amount='8000')
        top = self.auction.highest_bid
        self.assertEqual((top.bidder, top.amount), (self.buyer, Decimal('8000.00')))

    def test_nobody_else_sees_a_maximum(self):
        self.place(self.buyer, '5000', max_amount='8000')
        self.client.force_authenticate(self.other_buyer)
        data = self.client.get(reverse('auction-detail', args=[self.auction.id])).data
        self.assertIsNone(data['my_max_bid'])
        self.assertEqual(data['current_price'], '5000.00')
        self.client.force_authenticate(self.buyer)
        self.assertEqual(self.client.get(reverse('auction-detail', args=[self.auction.id])).data['my_max_bid'], '8000.00')
        bids = self.client.get(reverse('auction-bids', args=[self.auction.id])).data['results']
        self.assertNotIn('max_amount', bids[0])

    def test_a_maximum_below_the_bid_is_refused(self):
        self.assertEqual(self.place(self.buyer, '6000', max_amount='5500').status_code, 400)
        self.assertFalse(MaxBid.objects.exists())

    def test_the_outbid_leader_gets_an_alert_and_a_defended_bid_does_not(self):
        self.place(self.buyer, '5000')
        with self.captureOnCommitCallbacks(execute=True):
            self.place(self.other_buyer, '5100')
        self.assertTrue(Alert.objects.filter(account=self.buyer).exists())
        Alert.objects.all().delete()
        with self.captureOnCommitCallbacks(execute=True):
            self.place(self.other_buyer, '5200', max_amount='9000')
            self.place(self.buyer, '5300')
        self.assertFalse(Alert.objects.filter(account=self.other_buyer).exists())


@override_settings(AUCTION_PAYMENT_GATEWAY=INSTANT)
class ReserveTests(AuctionTestCase):
    def test_the_seller_sees_the_reserve_and_bidders_only_whether_it_is_met(self):
        self.client.force_authenticate(self.seller)
        response = self.client.post(reverse('auction-list'), self.auction_payload(reserve_price='7000.00'), format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(response.data['reserve_price'], '7000.00')
        self.client.force_authenticate(self.buyer)
        data = self.client.get(reverse('auction-detail', args=[response.data['id']])).data
        self.assertIsNone(data['reserve_price'])
        self.assertTrue(data['has_reserve'])
        self.assertFalse(data['reserve_met'])

    def test_a_reserve_must_be_above_the_starting_price(self):
        self.client.force_authenticate(self.seller)
        response = self.client.post(reverse('auction-list'), self.auction_payload(reserve_price='4000.00'), format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('reserve_price', response.data)

    def test_an_auction_ending_below_the_reserve_ends_unsold_and_refunds_everyone(self):
        auction = self.create_auction(reserve_price=Decimal('7000.00'))
        services.confirm_deposit(services.request_deposit(auction, self.buyer)[0])
        services.place_bid(auction, self.buyer, '6000')
        Auction.objects.filter(pk=auction.pk).update(ends_at=timezone.now() - timedelta(seconds=1))
        auction = services.settle_auction(auction)
        self.assertEqual(auction.status, Auction.Status.ENDED)
        self.assertIsNone(auction.winning_bid)
        self.assertFalse(auction.orders.exists())
        self.assertEqual(auction.deposits.get().status, 'released')

    def test_a_maximum_that_reaches_the_reserve_bids_up_to_it(self):
        auction = self.create_auction(reserve_price=Decimal('7000.00'))
        services.confirm_deposit(services.request_deposit(auction, self.buyer)[0])
        services.place_bid(auction, self.buyer, '5000', max_amount='7500')
        self.assertEqual(auction.highest_bid.amount, Decimal('7000.00'))
        self.assertTrue(Auction.objects.get(pk=auction.pk).reserve_met)


@override_settings(AUCTION_PAYMENT_GATEWAY=INSTANT)
class SettleOnReadTests(AuctionTestCase):
    def test_opening_an_auction_after_its_end_closes_it_at_once(self):
        auction = self.create_auction()
        services.confirm_deposit(services.request_deposit(auction, self.buyer)[0])
        services.place_bid(auction, self.buyer, '5000')
        Auction.objects.filter(pk=auction.pk).update(ends_at=timezone.now() - timedelta(seconds=1))
        data = self.client.get(reverse('auction-detail', args=[auction.id])).data
        self.assertEqual(data['status'], 'ended')
        self.assertEqual(data['winning_bid_amount'], '5000.00')

    def test_the_list_closes_finished_auctions_too(self):
        auction = self.create_auction(ends_at=timezone.now() + timedelta(days=1))
        Auction.objects.filter(pk=auction.pk).update(ends_at=timezone.now() - timedelta(seconds=1))
        self.client.get(reverse('auction-list'))
        self.assertEqual(Auction.objects.get(pk=auction.pk).status, Auction.Status.ENDED)


class WatchTests(AuctionTestCase):
    def test_watching_lists_the_auction_and_tells_the_watcher_once_before_it_ends(self):
        auction = self.create_auction(ends_at=timezone.now() + timedelta(minutes=30))
        self.client.force_authenticate(self.buyer)
        response = self.client.post(reverse('auction-watch', args=[auction.id]))
        self.assertTrue(response.data['is_watching'])
        self.assertEqual([item['id'] for item in self.client.get(reverse('auction-watching')).data['results']], [auction.id])
        call_command('close_auctions', stdout=open('/dev/null', 'w'))
        call_command('close_auctions', stdout=open('/dev/null', 'w'))
        self.assertEqual(Alert.objects.filter(account=self.buyer).count(), 1)
        self.client.delete(reverse('auction-watch', args=[auction.id]))
        self.assertFalse(AuctionWatch.objects.exists())

    def test_only_the_seller_sees_the_watcher_count(self):
        auction = self.create_auction()
        services.watch(auction, self.buyer)
        self.client.force_authenticate(self.buyer)
        self.assertIsNone(self.client.get(reverse('auction-detail', args=[auction.id])).data['watcher_count'])
        self.client.force_authenticate(self.seller)
        self.assertEqual(self.client.get(reverse('auction-detail', args=[auction.id])).data['watcher_count'], 1)

    def test_ending_soon_filter(self):
        soon = self.create_auction(ends_at=timezone.now() + timedelta(minutes=30))
        other = LiveAnimalPost_for(self)
        self.create_auction(live_animal_post=other, ends_at=timezone.now() + timedelta(days=2))
        ids = [item['id'] for item in self.client.get(reverse('auction-list'), {'ending_within_hours': 1}).data['results']]
        self.assertEqual(ids, [soon.id])


def LiveAnimalPost_for(case):
    from post.models import LiveAnimalPost
    return LiveAnimalPost.objects.create(account=case.seller, species=case.species, title='Another', description='x', contact_info='{}')


class RelistAndStatsTests(AuctionTestCase):
    def test_an_unsold_auction_can_be_relisted_for_the_same_length(self):
        auction = self.create_auction(ends_at=timezone.now() + timedelta(days=2), reserve_price=Decimal('9000'))
        Auction.objects.filter(pk=auction.pk).update(status=Auction.Status.ENDED)
        self.client.force_authenticate(self.seller)
        response = self.client.post(reverse('auction-relist', args=[auction.id]))
        self.assertEqual(response.status_code, 201, response.data)
        new = Auction.objects.get(pk=response.data['id'])
        self.assertEqual((new.relisted_from_id, new.reserve_price, new.status), (auction.id, Decimal('9000.00'), 'active'))
        self.assertAlmostEqual((new.ends_at - new.starts_at).total_seconds(), timedelta(days=2, minutes=1).total_seconds(), delta=120)

    def test_a_running_auction_cannot_be_relisted(self):
        auction = self.create_auction()
        self.client.force_authenticate(self.seller)
        self.assertEqual(self.client.post(reverse('auction-relist', args=[auction.id])).status_code, 400)

    @override_settings(AUCTION_PAYMENT_GATEWAY=INSTANT)
    def test_seller_stats_count_sold_and_unsold(self):
        sold = self.create_auction()
        services.confirm_deposit(services.request_deposit(sold, self.buyer)[0])
        services.place_bid(sold, self.buyer, '6000')
        Auction.objects.filter(pk=sold.pk).update(ends_at=timezone.now() - timedelta(seconds=1))
        services.settle_auction(sold)
        unsold = self.create_auction(live_animal_post=LiveAnimalPost_for(self))
        Auction.objects.filter(pk=unsold.pk).update(status=Auction.Status.ENDED)
        self.client.force_authenticate(self.seller)
        stats = self.client.get(reverse('auction-stats')).data
        self.assertEqual((stats['ended'], stats['sold'], stats['sell_through'], stats['total_sold']), (2, 1, 0.5, '6000.00'))
        self.assertEqual(stats['average_over_start'], 1.2)


@override_settings(AUCTION_PAYMENT_GATEWAY=INSTANT, SHILL_FLAG_SCORE=60)
class ShillReviewTests(AuctionTestCase):
    def test_a_bidder_on_the_sellers_device_who_only_bids_on_them_is_flagged(self):
        listings = [self.listing] + [LiveAnimalPost_for(self) for _ in range(2)]
        for listing in listings:
            auction = self.create_auction(live_animal_post=listing, client_hash='seller-device')
            services.confirm_deposit(services.request_deposit(auction, self.buyer)[0])
            services.confirm_deposit(services.request_deposit(auction, self.other_buyer)[0])
            services.place_bid(auction, self.other_buyer, '5000')
            services.place_bid(auction, self.buyer, '5100', client_hash='seller-device')
            services.place_bid(auction, self.other_buyer, '5200')
            Auction.objects.filter(pk=auction.pk).update(ends_at=timezone.now() - timedelta(seconds=1))
            with self.captureOnCommitCallbacks(execute=True):
                services.settle_auction(auction)
        flag = ShillFlag.objects.get()
        self.assertEqual((flag.bidder, flag.seller), (self.buyer, self.seller))
        self.assertTrue(flag.signals['shared_device'])
        self.assertGreaterEqual(flag.score, 60)

    def test_an_ordinary_bidder_is_not_flagged(self):
        auction = self.create_auction()
        services.confirm_deposit(services.request_deposit(auction, self.buyer)[0])
        services.place_bid(auction, self.buyer, '5000', client_hash='buyer-phone')
        self.buyer.date_joined = timezone.now() - timedelta(days=400)
        self.buyer.save()
        Auction.objects.filter(pk=auction.pk).update(ends_at=timezone.now() - timedelta(seconds=1))
        with self.captureOnCommitCallbacks(execute=True):
            services.settle_auction(auction)
        self.assertFalse(ShillFlag.objects.exists())

    def test_client_hash_never_stores_the_address(self):
        class Request:
            META = {'REMOTE_ADDR': '203.0.113.9', 'HTTP_USER_AGENT': 'Phone'}
        value = shill.client_hash(Request())
        self.assertEqual(len(value), 32)
        self.assertNotIn('203', value)
