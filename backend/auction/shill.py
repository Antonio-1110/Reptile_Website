"""
Shill-bid review (issue #104): after an auction closes, each of its bidders is checked for patterns
that suggest the seller bidding up their own price from a second account. A pair scoring
settings.SHILL_FLAG_SCORE or more becomes a ShillFlag on the staff page. Nothing happens to anyone
automatically; staff look and decide.

Where a bid or auction came from is kept only as a keyed hash (client_hash), never the address, so
the database can tell "same device or network" without storing anything that identifies a person.
"""
import hashlib
import hmac

from django.conf import settings
from django.utils import timezone

from .models import Auction, Bid, ShillFlag

# Weights; their sum for a pair is its score (0-100).
WEIGHTS = {
    'shared_device': 50,      # bid from the same device or network the seller started an auction from
    'seller_share': 25,       # most of their bidding is on this one seller
    'never_wins': 15,         # keeps bidding on this seller and never wins
    'new_account': 10,        # a young account
}
MIN_AUCTIONS = 3
NEW_ACCOUNT_DAYS = 30


def client_hash(request):
    """A keyed hash of the request's address and browser. Behind Heroku's router the client is the
    first X-Forwarded-For entry."""
    forwarded = request.META.get('HTTP_X_FORWARDED_FOR', '')
    address = forwarded.split(',')[0].strip() or request.META.get('REMOTE_ADDR', '')
    agent = request.META.get('HTTP_USER_AGENT', '')[:300]
    if not address:
        return ''
    return hmac.new(settings.SECRET_KEY.encode(), f'{address}|{agent}'.encode(), hashlib.sha256).hexdigest()[:32]


def signals_for(bidder, seller):
    """What the pair's history says, as {signal: value}, and the score."""
    seller_auctions = Auction.objects.filter(seller=seller)
    bid_on = set(Bid.objects.filter(bidder=bidder).values_list('auction_id', flat=True).distinct())
    on_seller = set(seller_auctions.filter(pk__in=bid_on).values_list('pk', flat=True))
    wins = seller_auctions.filter(pk__in=on_seller, winning_bid__bidder=bidder).count()
    signals = {'auctions_bid': len(on_seller), 'wins': wins}
    score = 0

    seller_hashes = set(seller_auctions.exclude(client_hash='').values_list('client_hash', flat=True))
    bidder_hashes = set(Bid.objects.filter(bidder=bidder).exclude(client_hash='').values_list('client_hash', flat=True))
    if seller_hashes & bidder_hashes:
        signals['shared_device'] = True
        score += WEIGHTS['shared_device']

    share = round(100 * len(on_seller) / len(bid_on)) if bid_on else 0
    if len(on_seller) >= MIN_AUCTIONS and share >= 80:
        signals['seller_share'] = share
        score += WEIGHTS['seller_share']
    if len(on_seller) >= MIN_AUCTIONS and wins == 0:
        score += WEIGHTS['never_wins']
        signals['raised_others'] = Bid.objects.filter(bidder=bidder, auction_id__in=on_seller).count()

    age = (timezone.now() - bidder.date_joined).days
    if age < NEW_ACCOUNT_DAYS:
        signals['account_age_days'] = age
        score += WEIGHTS['new_account']
    return signals, score


def review_auction(auction):
    """Check every bidder of a closed auction against its seller; raise or update flags."""
    from account.models import Account

    bidder_ids = set(Bid.objects.filter(auction=auction).exclude(bidder_id=auction.seller_id).values_list('bidder_id', flat=True))
    flagged = []
    for bidder in Account.objects.filter(pk__in=bidder_ids):
        signals, score = signals_for(bidder, auction.seller)
        if score < settings.SHILL_FLAG_SCORE:
            continue
        flag, created = ShillFlag.objects.get_or_create(
            bidder=bidder, seller=auction.seller,
            defaults={'auction': auction, 'signals': signals, 'score': score},
        )
        # A flag staff already decided stays decided; an open one keeps the latest picture.
        if not created and flag.status == ShillFlag.Status.OPEN:
            flag.auction, flag.signals, flag.score = auction, signals, score
            flag.save(update_fields=['auction', 'signals', 'score', 'updated_at'])
        flagged.append(flag)
    return flagged
