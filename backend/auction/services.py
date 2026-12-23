"""
Auction rules in one place, so the API, the admin, management commands and (later) payment webhooks
all behave the same way. Anything that moves money goes through the configured payment gateway, and
all money (deposits, buy-now payments) is collected and held by the platform.

Direct auctions (Auction.PaymentMode.DIRECT, the default while settings.AUCTION_DEPOSITS_REQUIRED is off)
take no money at all: the winner pays the seller. Instead of a deposit, a bidder has to qualify
(bidding_status): LINE linked, a verified phone, fewer than BIDDING_STRIKE_LIMIT strikes, and the
new-bidder limits until they have completed a few purchases.
"""
import logging
from datetime import timedelta
from decimal import Decimal

from django.conf import settings
from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _

from common.money import format_money
from . import notifications, orders
from .errors import AuctionError
from .models import Auction, AuctionWatch, Bid, BiddingStrike, BuyNowPurchase, Deposit, Incident, MaxBid, Order
from .payments import get_payment_gateway, resume_payment

logger = logging.getLogger(__name__)




def plan_fee_rate(account):
    """The share of an auction sale kept as the marketplace fee on this account's plan, or None."""
    if not account.can_start_auction:
        return None
    return settings.AUCTION_FEE_RATE_PRO if account.is_paid_account else settings.AUCTION_FEE_RATE_COMMERCIAL


def launch_offer_ends(account):
    """When this account's launch offer (no auction fee) ends, or None if it never had one."""
    cutoff = settings.LAUNCH_OFFER_JOINED_BEFORE
    if settings.LAUNCH_OFFER_DAYS <= 0 or (cutoff and account.date_joined.date() >= cutoff):
        return None
    return account.date_joined + timedelta(days=settings.LAUNCH_OFFER_DAYS)


def fee_rate_for(account, at=None):
    """The fee rate an auction this account starts at `at` (default now) keeps until it's settled."""
    at = at or timezone.now()
    ends = launch_offer_ends(account)
    if ends and at < ends:
        return Decimal('0')
    return plan_fee_rate(account)


def deposit_amount_for(starting_price):
    rate_amount = (Decimal(starting_price) * settings.AUCTION_DEPOSIT_RATE).quantize(Decimal('0.01'))
    return max(rate_amount, settings.AUCTION_MIN_DEPOSIT)


def new_auction_payment_mode():
    """The payment mode an auction created now gets (it keeps it until it's settled)."""
    return Auction.PaymentMode.PLATFORM if settings.AUCTION_DEPOSITS_REQUIRED else Auction.PaymentMode.DIRECT


# --- Who may bid in a direct auction -------------------------------------------------------------

def completed_purchases(account):
    """Auction purchases the account has completed (paid for, as the seller confirmed or the sale finished)."""
    return Order.objects.filter(buyer=account, status=Order.Status.COMPLETED).count()


def active_commitments(account, exclude_auction=None):
    """
    Direct auctions the account is in right now: still bidding on, or won and not paid for yet. Deposit
    auctions don't count: the deposit already protects their sellers.
    """
    direct = Auction.PaymentMode.DIRECT
    bidding = set(
        Bid.objects.filter(bidder=account, auction__status=Auction.Status.ACTIVE, auction__payment_mode=direct)
        .values_list('auction_id', flat=True).distinct()
    )
    unpaid = set(
        Order.objects.filter(buyer=account, status=Order.Status.AWAITING_PAYMENT, auction__payment_mode=direct)
        .values_list('auction_id', flat=True)
    )
    auctions = bidding | unpaid
    auctions.discard(getattr(exclude_auction, 'pk', None))
    return len(auctions)


def bidding_status(account):
    """
    Everything that decides whether the account may bid in a direct auction, for the bid panel's
    checklist and for check_can_bid (the same numbers, so the page never promises what the API refuses).
    """
    strikes = BiddingStrike.active_count(account)
    payments = completed_purchases(account)
    is_new = payments < settings.NEW_BIDDER_PAYMENTS_REQUIRED
    return {
        'line_linked': account.line_linked,
        'phone_verified': account.phone_verified,
        'strikes': strikes,
        'strike_limit': settings.BIDDING_STRIKE_LIMIT,
        'blocked': strikes >= settings.BIDDING_STRIKE_LIMIT,
        'completed_payments': payments,
        'payments_required': settings.NEW_BIDDER_PAYMENTS_REQUIRED,
        'new_bidder': is_new,
        'max_bid': str(settings.NEW_BIDDER_MAX_BID) if is_new else None,
        'max_active_auctions': settings.NEW_BIDDER_MAX_ACTIVE_AUCTIONS if is_new else None,
        'active_auctions': active_commitments(account),
        'payment_hours': settings.ORDER_PAYMENT_HOURS,
        'currency': settings.AUCTION_CURRENCY,
    }


def check_can_bid(auction, account, amount=None):
    """Refuse a bid in a direct auction from someone who doesn't qualify (see bidding_status)."""
    if not account.line_linked:
        raise AuctionError(_('Link your LINE account before bidding.'))
    if not account.phone_verified:
        raise AuctionError(_('Verify your phone number before bidding.'))
    if BiddingStrike.active_count(account) >= settings.BIDDING_STRIKE_LIMIT:
        raise AuctionError(_("You can't bid: sellers reported %(count)s auctions you won and didn't pay for.") % {
            'count': BiddingStrike.active_count(account),
        })
    if completed_purchases(account) >= settings.NEW_BIDDER_PAYMENTS_REQUIRED:
        return
    if amount is not None and amount > settings.NEW_BIDDER_MAX_BID:
        raise AuctionError(_('Until you have completed %(count)s purchases, you can bid up to %(amount)s.') % {
            'count': settings.NEW_BIDDER_PAYMENTS_REQUIRED,
            'amount': format_money(settings.NEW_BIDDER_MAX_BID, auction.currency),
        })
    already_in = auction.bids.filter(bidder=account).exists()
    if not already_in and active_commitments(account, exclude_auction=auction) >= settings.NEW_BIDDER_MAX_ACTIVE_AUCTIONS:
        raise AuctionError(_('Until you have completed %(count)s purchases, you can be in %(auctions)s auctions at a time (bidding, or won and not yet paid).') % {
            'count': settings.NEW_BIDDER_PAYMENTS_REQUIRED,
            'auctions': settings.NEW_BIDDER_MAX_ACTIVE_AUCTIONS,
        })


def request_deposit(auction, account):
    """
    Start (or restart, after a failed payment) the bidder's deposit for this auction.
    Returns (deposit, client_data); client_data tells the frontend how to pay, if payment is needed.
    """
    orders.check_auctions_enabled()
    if auction.is_direct:
        raise AuctionError(_('This auction takes no deposit.'))
    if auction.seller_id == account.id:
        raise AuctionError(_("You can't bid on your own auction."))
    if auction.status != Auction.Status.ACTIVE or timezone.now() >= auction.ends_at:
        raise AuctionError(_('This auction is no longer accepting bids.'))

    with transaction.atomic():
        # Lock the auction, not just the deposit: when the bidder has no deposit yet there is no row to
        # lock, and a double-click would insert two and hit the one-deposit-per-bidder constraint.
        Auction.objects.select_for_update().get(pk=auction.pk)
        deposit = Deposit.objects.select_for_update().filter(auction=auction, account=account).first()
        if deposit and deposit.status == Deposit.Status.HELD:
            return deposit, {}
        if deposit and deposit.status == Deposit.Status.PENDING:
            return deposit, resume_payment(deposit)

        gateway = get_payment_gateway()
        if deposit is None:
            deposit = Deposit(auction=auction, account=account)
        deposit.amount = auction.deposit_amount
        deposit.currency = auction.currency
        deposit.provider = gateway.name
        deposit.status = Deposit.Status.PENDING
        deposit.save()

        payment = gateway.collect(deposit)
        deposit.status = Deposit.Status.HELD if payment.paid else Deposit.Status.PENDING
        deposit.provider_reference = payment.provider_reference
        deposit.save(update_fields=['status', 'provider_reference', 'updated_at'])
    return deposit, payment.client_data


def confirm_deposit(deposit, provider_reference=None):
    """The gateway (or staff) reports the deposit as paid."""
    with transaction.atomic():
        # Auction first, then deposit: the same order settle_auction takes them in, so a payment arriving
        # as the auction closes waits its turn instead of deadlocking.
        auction = Auction.objects.select_for_update().get(pk=deposit.auction_id)
        deposit = Deposit.objects.select_for_update().get(pk=deposit.pk)
        deposit.auction = auction
        if deposit.status != Deposit.Status.PENDING:
            return deposit
        deposit.status = Deposit.Status.HELD
        if provider_reference:
            deposit.provider_reference = provider_reference
        deposit.save(update_fields=['status', 'provider_reference', 'updated_at'])

        # Paid after the auction closed: nothing left to bid on, so hand the money straight back.
        if deposit.auction.status != Auction.Status.ACTIVE:
            _close_deposit(deposit, get_payment_gateway())
    return deposit


def fail_deposit(deposit):
    """The gateway reports the payment failed or was abandoned; the bidder may try again."""
    Deposit.objects.filter(pk=deposit.pk, status=Deposit.Status.PENDING).update(
        status=Deposit.Status.FAILED, updated_at=timezone.now(),
    )


def release_deposit(deposit):
    """Refund a held deposit (e.g. staff resolving a winner's deposit by hand)."""
    with transaction.atomic():
        deposit = Deposit.objects.select_for_update().get(pk=deposit.pk)
        if deposit.status == Deposit.Status.HELD:
            get_payment_gateway().refund(deposit)
            deposit.status = Deposit.Status.RELEASED
            deposit.save(update_fields=['status', 'updated_at'])
    return deposit


def capture_deposit(deposit):
    """Keep a held deposit (e.g. apply it to the winner's payment, or forfeit it if they back out)."""
    with transaction.atomic():
        deposit = Deposit.objects.select_for_update().get(pk=deposit.pk)
        if deposit.status == Deposit.Status.HELD:
            get_payment_gateway().keep(deposit)
            deposit.status = Deposit.Status.CAPTURED
            deposit.save(update_fields=['status', 'updated_at'])
    return deposit


def place_bid(auction, bidder, amount, max_amount=None, client_hash=''):
    """
    Bid `amount` now, optionally with a maximum: the site then bids for the bidder, one increment at a
    time, only as far as it takes to keep them ahead (eBay-style proxy bidding), and up to the reserve
    if that's within their maximum. Returns the bidder's own bid; afterwards other bidders' maximums
    may already have answered it (check auction.highest_bid).
    """
    orders.check_auctions_enabled()
    amount = Decimal(amount)
    max_amount = Decimal(max_amount) if max_amount not in (None, '') else None
    with transaction.atomic():
        # Lock the auction so two simultaneous bids can't both beat the same current price.
        auction = Auction.objects.select_for_update().get(pk=auction.pk)

        if auction.seller_id == bidder.id:
            raise AuctionError(_("You can't bid on your own auction."))
        if not auction.is_open:
            raise AuctionError(_('This auction is not accepting bids right now.'))
        if max_amount is not None and max_amount < amount:
            raise AuctionError(_('Your maximum bid must be at least your bid.'))

        if auction.is_direct:
            deposit = None
            # The new-bidder cap applies to everything the site might bid for them.
            check_can_bid(auction, bidder, max_amount or amount)
        else:
            deposit = Deposit.objects.filter(auction=auction, account=bidder, status=Deposit.Status.HELD).first()
            if deposit is None:
                raise AuctionError(_('Pay the deposit for this auction before bidding.'))

        minimum = auction.minimum_next_bid
        if amount < minimum:
            raise AuctionError(_('Your bid must be at least %(amount)s.') % {'amount': format_money(minimum, auction.currency)})

        previous_leader = getattr(auction.highest_bid, 'bidder', None)
        # Raising your own maximum replaces it; a plain bid leaves an existing (higher) maximum alone.
        existing = MaxBid.objects.filter(auction=auction, bidder=bidder).first()
        if max_amount is not None:
            if existing:
                existing.amount = max_amount
                existing.save(update_fields=['amount', 'updated_at'])
            else:
                MaxBid.objects.create(auction=auction, bidder=bidder, amount=max_amount)
        bid = _add_bid(auction, bidder, amount, deposit, client_hash=client_hash)
        _answer_with_max_bids(auction)
        # Only the bidder who lost the lead hears about it. When someone's maximum answers the new bid
        # at once, the bidder sees that in the response instead of an alert.
        leader = auction.highest_bid.bidder
        if previous_leader is not None and previous_leader.pk not in (leader.pk, bidder.pk):
            _tell_outbid(auction, previous_leader)
        return bid


def _add_bid(auction, bidder, amount, deposit=None, automatic=False, client_hash=''):
    if deposit is None and not auction.is_direct:
        deposit = Deposit.objects.filter(auction=auction, account=bidder, status=Deposit.Status.HELD).first()
    bid = Bid.objects.create(
        auction=auction, bidder=bidder, amount=amount, deposit=deposit, is_automatic=automatic, client_hash=client_hash,
    )
    _extend_if_sniped(auction, bid.created_at)
    return bid


def _max_for(auction, bidder_id):
    max_bid = MaxBid.objects.filter(auction=auction, bidder_id=bidder_id).first()
    return max_bid.amount if max_bid else None


def _answer_with_max_bids(auction):
    """
    Let maximum bids answer each other until nobody's maximum can beat the leader. Each round adds at
    least one increment, so it ends. On a tie the maximum set first wins. Runs under place_bid's lock.
    """
    increment = auction.min_increment
    while True:
        top = auction.highest_bid
        leader_max_bid = MaxBid.objects.filter(auction=auction, bidder_id=top.bidder_id).first()
        leader_max = max(leader_max_bid.amount if leader_max_bid else top.amount, top.amount)
        challenger = (
            MaxBid.objects.filter(auction=auction, amount__gte=top.amount + increment)
            .exclude(bidder_id=top.bidder_id).order_by('-amount', 'updated_at').first()
        )
        if challenger is None:
            break
        set_first = leader_max_bid is not None and challenger.updated_at < leader_max_bid.updated_at
        if challenger.amount == leader_max and set_first:
            # A tie goes to the maximum that was set first.
            _add_bid(auction, challenger.bidder, challenger.amount, automatic=True)
            break
        if challenger.amount > leader_max:
            # The challenger takes the lead, paying one increment over the leader's maximum (or their own max).
            price = max(top.amount + increment, min(challenger.amount, leader_max + increment))
            _add_bid(auction, challenger.bidder, price, automatic=True)
        else:
            # The leader's maximum holds: the challenger bid all they would, the leader answers.
            if challenger.amount < leader_max:
                _add_bid(auction, challenger.bidder, challenger.amount, automatic=True)
            answer = min(leader_max, challenger.amount + increment)
            if answer > auction.highest_bid.amount:
                _add_bid(auction, top.bidder, answer, automatic=True)
            break
    # A maximum that reaches the reserve bids up to it: below the reserve the leader can't win anyway.
    top = auction.highest_bid
    if auction.reserve_price is not None and top.amount < auction.reserve_price:
        leader_max = _max_for(auction, top.bidder_id)
        if leader_max is not None and leader_max >= auction.reserve_price:
            _add_bid(auction, top.bidder, auction.reserve_price, automatic=True)


def _tell_outbid(auction, account):
    from alerts.services import listing_path, notify

    title = auction.post.title
    transaction.on_commit(lambda: notify([account], lambda: (
        _('You\'ve been outbid on "%(title)s"') % {'title': title},
        _('Someone bid more than you. Bid again before the auction ends if you still want it.'),
    ), link=listing_path(auction.post)))


def _extend_if_sniped(auction, bid_time):
    """
    A bid just before the end would leave nobody time to answer it, so it pushes the end time back.
    Runs under the auction lock taken by place_bid, so settle_auction can't close it meanwhile.
    """
    window = timedelta(minutes=settings.AUCTION_EXTEND_WINDOW_MINUTES)
    if not window or auction.ends_at - bid_time > window:
        return
    new_end = bid_time + timedelta(minutes=settings.AUCTION_EXTEND_BY_MINUTES)
    if new_end > auction.ends_at:
        auction.ends_at = new_end
        auction.save(update_fields=['ends_at', 'updated_at'])


def cancel_auction(auction):
    with transaction.atomic():
        auction = Auction.objects.select_for_update().get(pk=auction.pk)
        if auction.status != Auction.Status.ACTIVE:
            raise AuctionError(_('This auction has already closed.'))
        if auction.bids.exists():
            raise AuctionError(_("An auction can't be cancelled once someone has bid."))
        auction.status = Auction.Status.CANCELLED
        auction.save(update_fields=['status', 'updated_at'])
        _close_deposits(auction, keep_account_id=None)
        _cancel_pending_purchases(auction)
    return auction


def settle_auction(auction):
    """
    Close an auction whose end time has passed: record the winning bid and refund every other
    bidder's deposit. The winner's deposit stays HELD until the sale is completed.
    """
    with transaction.atomic():
        auction = Auction.objects.select_for_update().get(pk=auction.pk)
        if auction.status != Auction.Status.ACTIVE or timezone.now() < auction.ends_at:
            return auction
        top = auction.highest_bid
        # Below the reserve nobody wins: everyone's deposit goes back, as if nobody had bid.
        auction.winning_bid = top if top and (auction.reserve_price is None or top.amount >= auction.reserve_price) else None
        auction.status = Auction.Status.ENDED
        auction.save(update_fields=['winning_bid', 'status', 'updated_at'])
        winner_id = auction.winning_bid.bidder_id if auction.winning_bid else None
        losing_deposits = list(
            auction.deposits.select_related('account').exclude(account_id=winner_id)
            .filter(status=Deposit.Status.HELD)
        )
        _close_deposits(auction, keep_account_id=winner_id)
        _cancel_pending_purchases(auction)
        if auction.winning_bid:
            order = orders.create_bid_order(auction, auction.winning_bid)
            transaction.on_commit(lambda: notifications.auction_won(order, losing_deposits))
        settled = auction
        transaction.on_commit(lambda: _after_close(settled))
    return auction


def _after_close(auction):
    # Best effort: a failure here must never undo or block closing the auction.
    try:
        from . import shill
        shill.review_auction(auction)
    except Exception:
        logger.exception('Shill-bid review failed for auction %s', auction.pk)


def settle_if_due(auction):
    """Close an auction the moment someone looks at it after its end, rather than at the next scheduled run."""
    if auction.status == Auction.Status.ACTIVE and auction.ends_at <= timezone.now():
        return settle_auction(auction)
    return auction


# --- Watching, relisting, stats -------------------------------------------------------------------

def watch(auction, account):
    AuctionWatch.objects.get_or_create(auction=auction, account=account)


def unwatch(auction, account):
    AuctionWatch.objects.filter(auction=auction, account=account).delete()


def send_ending_soon_alerts(within=None):
    """Tell watchers (once) that an auction they follow ends within the hour. Run by close_auctions."""
    from alerts.services import listing_path, notify

    within = within or timedelta(minutes=settings.AUCTION_ENDING_SOON_MINUTES)
    now = timezone.now()
    watches = AuctionWatch.objects.filter(
        ending_alert_sent_at__isnull=True, auction__status=Auction.Status.ACTIVE,
        auction__ends_at__gt=now, auction__ends_at__lte=now + within,
    ).select_related('auction__live_animal_post', 'auction__equipment_post', 'account')
    sent = 0
    for item in watches:
        auction = item.auction
        title = auction.post.title
        notify([item.account], lambda: (
            _('"%(title)s" ends soon') % {'title': title},
            _('An auction you are watching ends within the hour.'),
        ), link=listing_path(auction.post))
        item.ending_alert_sent_at = now
        item.save(update_fields=['ending_alert_sent_at'])
        sent += 1
    return sent


def relist(auction, seller, days=None):
    """Run an unsold auction again with the same prices, for the same length of time (or `days`)."""
    orders.check_auctions_enabled()
    if auction.seller_id != seller.id:
        raise AuctionError(_('Only the seller can relist this auction.'))
    unsold = auction.status == Auction.Status.CANCELLED or (
        auction.status == Auction.Status.ENDED and not auction.winning_bid_id and not auction.winning_purchase_id
    ) or (auction.status == Auction.Status.ENDED and orders.sale_fell_through(auction))
    if not unsold:
        raise AuctionError(_('Only an auction that ended unsold can be relisted.'))
    post = auction.post
    if post.status == post.Status.SOLD:
        raise AuctionError(_("A sold listing can't be auctioned."))
    if auction.live_animal_post_id and post.clutch_animals.exists():
        raise AuctionError(_("A clutch listing can't be auctioned. Auction one animal as its own listing."))
    listing = {'live_animal_post': post} if auction.live_animal_post_id else {'equipment_post': post}
    if Auction.objects.filter(status=Auction.Status.ACTIVE, **listing).exists():
        raise AuctionError(_('This listing already has an active auction.'))
    check_can_start_auction(seller)
    duration = timedelta(days=int(days)) if days else auction.ends_at - auction.starts_at
    duration = max(timedelta(hours=settings.AUCTION_MIN_DURATION_HOURS), min(duration, timedelta(days=settings.AUCTION_MAX_DURATION_DAYS)))
    now = timezone.now()
    mode = new_auction_payment_mode()
    return Auction.objects.create(
        seller=seller, starting_price=auction.starting_price, min_increment=auction.min_increment,
        buy_now_price=auction.buy_now_price if mode == Auction.PaymentMode.PLATFORM else None,
        reserve_price=auction.reserve_price, payment_mode=mode,
        deposit_amount=Decimal('0') if mode == Auction.PaymentMode.DIRECT else deposit_amount_for(auction.starting_price),
        fee_rate=Decimal('0') if mode == Auction.PaymentMode.DIRECT else fee_rate_for(seller),
        currency=auction.currency, starts_at=now, ends_at=now + duration, relisted_from=auction, **listing,
    )


def seller_stats(seller):
    """How a seller's auctions have gone: run, sold, sell-through and final price against the start."""
    finished = Auction.objects.filter(seller=seller, status=Auction.Status.ENDED).select_related('winning_bid', 'winning_purchase')
    sold = [auction for auction in finished if auction.sold_price is not None]
    over_start = [auction.sold_price / auction.starting_price for auction in sold if auction.starting_price]
    return {
        'active': Auction.objects.filter(seller=seller, status=Auction.Status.ACTIVE).count(),
        'ended': len(finished),
        'sold': len(sold),
        'sell_through': round(len(sold) / len(finished), 3) if finished else None,
        'total_sold': str(sum((auction.sold_price for auction in sold), Decimal('0')).quantize(Decimal('0.01'))),
        'average_over_start': round(float(sum(over_start) / len(over_start)), 3) if over_start else None,
        'watchers': AuctionWatch.objects.filter(auction__seller=seller, auction__status=Auction.Status.ACTIVE).count(),
    }



# --- Buy now --------------------------------------------------------------------------------------

def start_buy_now(auction, buyer):
    """
    Start paying the buy-now price in full. Nothing is reserved: several buyers may be paying at once,
    and the first payment to arrive wins (confirm_buy_now). Returns (purchase, client_data, competing),
    where competing is how many other buyers are paying right now.
    """
    orders.check_auctions_enabled()
    with transaction.atomic():
        auction = Auction.objects.select_for_update().get(pk=auction.pk)
        if auction.seller_id == buyer.id:
            raise AuctionError(
                _("You can't buy your own item.") if auction.equipment_post_id else _("You can't buy your own animal.")
            )
        if auction.buy_now_price is None or auction.is_direct:
            raise AuctionError(_("The seller hasn't offered a buy-now price for this auction."))
        if not auction.buy_now_open(auction.current_price):
            raise AuctionError(_('Buy now is no longer available for this auction.'))

        pending = auction.purchases.filter(status=BuyNowPurchase.Status.PENDING).select_related('buyer')
        existing = pending.select_for_update().filter(buyer=buyer).first()
        if existing:
            return existing, resume_payment(existing), pending.exclude(buyer=buyer).count()
        others = list(pending.exclude(buyer=buyer))

        gateway = get_payment_gateway()
        purchase = BuyNowPurchase.objects.create(
            auction=auction, buyer=buyer, amount=auction.buy_now_price, currency=auction.currency,
            provider=gateway.name,
        )
        payment = gateway.collect(purchase)
        purchase.provider_reference = payment.provider_reference
        purchase.save(update_fields=['provider_reference', 'updated_at'])
        if others:
            transaction.on_commit(lambda: notifications.buy_now_competition(auction, [purchase, *others]))

    if payment.paid:
        purchase = confirm_buy_now(purchase)
    return purchase, payment.client_data, len(others)


def confirm_buy_now(purchase, provider_reference=None):
    """
    The gateway (or staff) reports a buy-now payment as arrived. The first one wins: the auction
    closes, every deposit is refunded and other buyers' pending payments are cancelled. A payment that
    arrives after that is refunded in full.
    """
    with transaction.atomic():
        # Lock the auction first, so two payments arriving together are decided one at a time.
        auction = Auction.objects.select_for_update().select_related('seller').get(pk=purchase.auction_id)
        purchase = BuyNowPurchase.objects.select_for_update().select_related('buyer').get(pk=purchase.pk)
        if purchase.status not in (BuyNowPurchase.Status.PENDING, BuyNowPurchase.Status.CANCELLED):
            return purchase
        if provider_reference:
            purchase.provider_reference = provider_reference

        wins = auction.status == Auction.Status.ACTIVE and timezone.now() < auction.ends_at
        if not wins:
            get_payment_gateway().refund(purchase)
            purchase.status = BuyNowPurchase.Status.REFUNDED
            purchase.save(update_fields=['status', 'provider_reference', 'updated_at'])
            transaction.on_commit(lambda: notifications.paid_too_late(purchase))
            return purchase

        purchase.status = BuyNowPurchase.Status.PAID
        purchase.paid_at = timezone.now()
        purchase.save(update_fields=['status', 'paid_at', 'provider_reference', 'updated_at'])
        auction.status = Auction.Status.ENDED
        auction.winning_purchase = purchase
        auction.winning_bid = None
        auction.save(update_fields=['status', 'winning_purchase', 'winning_bid', 'updated_at'])

        bidder_deposits = [
            deposit for deposit in auction.deposits.select_related('account').exclude(account=purchase.buyer)
            if deposit.status in (Deposit.Status.HELD, Deposit.Status.PENDING)
        ]
        _close_deposits(auction, keep_account_id=None)  # the buyer's own deposit too, if they bid
        cancelled = _cancel_pending_purchases(auction)
        order = orders.create_buy_now_order(auction, purchase)
        transaction.on_commit(lambda: notifications.bought(order, bidder_deposits, cancelled))
    return purchase


def fail_buy_now(purchase):
    """The gateway reports the payment failed or was abandoned; the buyer may try again."""
    failed = BuyNowPurchase.objects.filter(pk=purchase.pk, status=BuyNowPurchase.Status.PENDING).update(
        status=BuyNowPurchase.Status.FAILED, updated_at=timezone.now(),
    )
    if failed:
        orders.record_incident(purchase.buyer, Incident.Kind.UNPAID_BUY_NOW, purchase.auction, 'Payment failed')


def _cancel_pending_purchases(auction):
    """The auction has closed: buy-now payments still in progress can no longer win."""
    pending = list(auction.purchases.select_for_update().select_related('buyer').filter(status=BuyNowPurchase.Status.PENDING))
    auction.purchases.filter(pk__in=[purchase.pk for purchase in pending]).update(
        status=BuyNowPurchase.Status.CANCELLED, updated_at=timezone.now(),
    )
    # Starting buy-now and never paying is worth tracking (it blocks nobody, but a pattern stands out).
    for purchase in pending:
        orders.record_incident(purchase.buyer, Incident.Kind.UNPAID_BUY_NOW, auction, 'Auction closed before payment arrived')
    return pending


def check_can_start_auction(account):
    """Commercial accounts only, and (when settings.SELLER_BOND_AMOUNT is set) with a bond held."""
    orders.check_auctions_enabled()
    if not account.can_start_auction:
        raise AuctionError(_('Auctions are available to commercial accounts. Upgrade your account to start one.'))
    if orders.bond_required() and not orders.has_bond(account):
        raise AuctionError(_('Post the seller bond of %(amount)s before starting an auction.') % {
            'amount': format_money(settings.SELLER_BOND_AMOUNT),
        })


def settle_due_auctions():
    due = Auction.objects.filter(status=Auction.Status.ACTIVE, ends_at__lte=timezone.now())
    return [settle_auction(auction) for auction in due]


def settle_due_now():
    """Settle whatever has ended, cheaply when nothing has (one indexed query), for list views."""
    if Auction.objects.filter(status=Auction.Status.ACTIVE, ends_at__lte=timezone.now()).exists():
        settle_due_auctions()


def _close_deposits(auction, keep_account_id):
    gateway = get_payment_gateway()
    for deposit in auction.deposits.select_for_update().exclude(account_id=keep_account_id):
        _close_deposit(deposit, gateway)


def _close_deposit(deposit, gateway):
    if deposit.status == Deposit.Status.PENDING:
        deposit.status = Deposit.Status.CANCELLED
    elif deposit.status == Deposit.Status.HELD:
        try:
            gateway.refund(deposit)
        except Exception:
            # Leave it HELD so it shows up for staff to refund, rather than failing the whole close.
            logger.exception('Could not release deposit %s', deposit.pk)
            return
        deposit.status = Deposit.Status.RELEASED
    else:
        return
    deposit.save(update_fields=['status', 'updated_at'])
