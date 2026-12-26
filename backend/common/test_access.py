"""
One sweep over every API route, so a new endpoint can't quietly skip the permission and privacy rules
in .github/AGENTS.md §3. Each route's access rule is declared in ACCESS below, and a test fails when
the URLconf has a write (or private read) that isn't declared there: adding an endpoint means deciding
who may call it. The per-feature test classes still own the detailed behaviour.
"""
import json
from datetime import timedelta
from decimal import Decimal

from django.urls import URLPattern, URLResolver, get_resolver, reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account
from alerts.models import Alert
from auction import services
from auction.models import Auction, Order
from features.switches import set_enabled
from genetics.models import Gene
from post.models import ContactRequest, EquipmentPost, LiveAnimalPost, SavedSearch, Species

# Who may call a route with a method:
#   public     anyone, signed in or not
#   signed_in  any signed-in account (the view may still refuse for business reasons)
#   owner      only the object's owner; anyone else is refused or can't see it
#   not_owner  any signed-in account except the owner (contacting, reporting, bidding on your own thing)
#   party      only the buyer or seller of an order or inquiry
#   staff      only staff accounts that confirmed their sign-in code (staff page)
ACCESS = {
    'profile': {'GET': 'signed_in', 'PUT': 'signed_in', 'PATCH': 'signed_in'},
    'account-plans': {'GET': 'public'},
    'seller-application': {'GET': 'signed_in', 'POST': 'signed_in'},
    'phone-send-code': {'POST': 'signed_in'},
    'phone-verify': {'POST': 'signed_in'},
    'seller-profile': {'GET': 'public'},
    'seller-reviews': {'GET': 'public', 'POST': 'not_owner', 'DELETE': 'signed_in'},
    'seller-by-username': {'GET': 'public'},
    'shop': {'GET': 'signed_in', 'PATCH': 'signed_in'},
    'shop-banner': {'POST': 'signed_in', 'DELETE': 'signed_in'},
    'shop-animals': {'GET': 'signed_in', 'POST': 'signed_in'},
    'shop-animals-order': {'POST': 'signed_in'},
    'shop-animal-detail': {'PATCH': 'owner', 'DELETE': 'owner'},

    'live-animal-list': {'GET': 'public', 'POST': 'signed_in'},
    'live-animal-detail': {'GET': 'public', 'PUT': 'owner', 'PATCH': 'owner', 'DELETE': 'owner'},
    'live-animal-mine': {'GET': 'signed_in'},
    'live-animal-performance': {'GET': 'signed_in'},
    'live-animal-renew': {'POST': 'owner'},
    'live-animal-sale-price': {'POST': 'owner'},
    'live-animal-favorites': {'GET': 'signed_in'},
    'live-animal-favorite': {'POST': 'signed_in', 'DELETE': 'signed_in'},
    'live-animal-contact': {'GET': 'not_owner', 'POST': 'not_owner'},
    'live-animal-report': {'POST': 'not_owner'},
    'live-animal-line-chat': {'POST': 'not_owner'},
    'live-animal-photos': {'POST': 'owner'},
    'live-animal-share-photo': {'GET': 'public'},
    'live-animal-similar': {'GET': 'public'},
    'live-animal-facets': {'GET': 'public'},
    'equipment-list': {'GET': 'public', 'POST': 'signed_in'},
    'equipment-detail': {'GET': 'public', 'PUT': 'owner', 'PATCH': 'owner', 'DELETE': 'owner'},
    'equipment-mine': {'GET': 'signed_in'},
    'equipment-performance': {'GET': 'signed_in'},
    'equipment-renew': {'POST': 'owner'},
    'equipment-sale-price': {'POST': 'owner'},
    'equipment-favorites': {'GET': 'signed_in'},
    'equipment-favorite': {'POST': 'signed_in', 'DELETE': 'signed_in'},
    'equipment-contact': {'GET': 'not_owner', 'POST': 'not_owner'},
    'equipment-report': {'POST': 'not_owner'},
    'equipment-line-chat': {'POST': 'not_owner'},
    'equipment-photos': {'POST': 'owner'},
    'equipment-share-photo': {'GET': 'public'},
    'equipment-similar': {'GET': 'public'},
    'equipment-facets': {'GET': 'public'},
    'gene-list': {'GET': 'public'},
    'gene-detail': {'GET': 'public'},
    'gene-name-suggestions': {'POST': 'signed_in'},
    'genetics-pairing': {'POST': 'public'},
    'search-suggestions': {'GET': 'public'},
    'species-list': {'GET': 'public'},
    'species-detail': {'GET': 'public'},
    'species-care': {'GET': 'public'},
    'saved-search-list': {'GET': 'signed_in', 'POST': 'signed_in'},
    'saved-search-detail': {'GET': 'owner', 'PATCH': 'owner', 'DELETE': 'owner'},
    'inquiry-list': {'GET': 'signed_in'},
    'inquiry-detail': {'GET': 'party'},
    'inquiry-replied': {'POST': 'owner'},  # the listing's seller
    'inquiry-waiting': {'GET': 'signed_in'},

    'auction-list': {'GET': 'public', 'POST': 'signed_in'},
    'auction-detail': {'GET': 'public'},
    'auction-mine': {'GET': 'signed_in'},
    'auction-rules': {'GET': 'public'},
    'auction-bidding-status': {'GET': 'signed_in'},
    'auction-seller-bond': {'GET': 'signed_in', 'POST': 'signed_in'},
    'auction-bids': {'GET': 'public', 'POST': 'not_owner'},
    'auction-deposit': {'POST': 'not_owner'},
    'auction-buy-now': {'POST': 'not_owner'},
    'auction-cancel': {'POST': 'owner'},
    'order-list': {'GET': 'signed_in'},
    'order-detail': {'GET': 'party'},
    'order-pay': {'POST': 'party'},
    'order-handed-over': {'POST': 'party'},
    'order-confirm': {'POST': 'party'},
    'order-report-problem': {'POST': 'party'},
    'order-runner-up': {'POST': 'party'},
    'order-decline': {'POST': 'party'},
    'order-accept': {'POST': 'party'},
    'order-payment-received': {'POST': 'party'},
    'order-report-non-payment': {'POST': 'party'},

    'features': {'GET': 'public'},
    'alert-list': {'GET': 'signed_in'},
    'alert-unread-count': {'GET': 'signed_in'},
    'alert-read-all': {'POST': 'signed_in'},
    'alert-read': {'POST': 'owner'},
    'auction-watch': {'POST': 'signed_in', 'DELETE': 'signed_in'},
    'auction-watching': {'GET': 'signed_in'},
    'auction-relist': {'POST': 'owner'},
    'auction-stats': {'GET': 'signed_in'},
    'account-blocks': {'GET': 'signed_in', 'POST': 'signed_in'},
    'account-block': {'DELETE': 'signed_in'},
    'account-following': {'GET': 'signed_in'},
    'seller-report': {'POST': 'not_owner'},
    'seller-follow': {'POST': 'not_owner', 'DELETE': 'signed_in'},
    'wanted-list': {'GET': 'public', 'POST': 'signed_in'},
    'wanted-detail': {'GET': 'public', 'PUT': 'owner', 'PATCH': 'owner', 'DELETE': 'owner'},
    'wanted-mine': {'GET': 'signed_in'},
    'wanted-replies': {'GET': 'owner', 'POST': 'not_owner'},
    'wanted-report': {'POST': 'not_owner'},
    'hatch-plan-list': {'GET': 'public', 'POST': 'signed_in'},
    'hatch-plan-detail': {'GET': 'public', 'PUT': 'owner', 'PATCH': 'owner', 'DELETE': 'owner'},
    'hatch-plan-mine': {'GET': 'signed_in'},
    'hatch-plan-joined': {'GET': 'signed_in'},
    'hatch-plan-waitlist': {'GET': 'owner', 'POST': 'not_owner', 'DELETE': 'not_owner'},
    'waitlist-spot-offer': {'POST': 'owner'},
    'waitlist-spot-remove': {'POST': 'owner'},
    'passport-list': {'GET': 'signed_in', 'POST': 'signed_in'},
    'passport-detail': {'GET': 'public', 'PUT': 'owner', 'PATCH': 'owner', 'DELETE': 'owner'},
    'passport-entries': {'POST': 'owner'},
    'passport-entry': {'DELETE': 'owner'},
    'passport-transfer': {'POST': 'owner', 'DELETE': 'owner'},
    'passport-clutch': {'POST': 'signed_in'},
    'passport-log': {'POST': 'signed_in'},
    'passport-claim': {'GET': 'signed_in', 'POST': 'signed_in'},
    'offer-list': {'GET': 'signed_in', 'POST': 'signed_in'},
    'offer-detail': {'GET': 'party'},
    'offer-accept': {'POST': 'party'},
    'offer-decline': {'POST': 'party'},
    'offer-counter': {'POST': 'party'},
    'offer-withdraw': {'POST': 'party'},
    'deal-list': {'GET': 'signed_in', 'POST': 'signed_in'},
    'deal-summary': {'GET': 'signed_in'},
    'deal-detail': {'GET': 'party'},
    'deal-extend': {'POST': 'party'},
    'deal-cancel': {'POST': 'party'},
    'deal-meetup': {'POST': 'party'},
    'deal-meetup-confirm': {'POST': 'party'},
    'deal-guarantee': {'POST': 'party'},
    'deal-handover': {'POST': 'party'},
    'deal-care-notes': {'PATCH': 'party'},
    'deal-messages': {'GET': 'party', 'POST': 'party'},
    'listing-question-list': {'GET': 'public', 'POST': 'signed_in'},
    'listing-question-detail': {'DELETE': 'party'},
    'listing-question-answer': {'POST': 'owner'},
    'listing-question-hide': {'POST': 'owner'},
    'buyer-reviews': {'GET': 'public', 'POST': 'not_owner', 'DELETE': 'signed_in'},
    'site-banner': {'GET': 'public'},
    'site-expos': {'GET': 'public'},
    'vet-clinics': {'GET': 'public'},
    'staff-2fa': {'GET': 'staff'},
    'staff-2fa-setup': {'POST': 'staff'},
    'staff-2fa-verify': {'POST': 'staff'},
    'staff-dashboard': {'GET': 'staff'},
    'staff-reports': {'GET': 'staff'},
    'staff-moderate-listing': {'POST': 'staff'},
    'staff-dismiss-account-reports': {'POST': 'staff'},
    'staff-moderate-wanted': {'POST': 'staff'},
    'staff-listings': {'GET': 'staff'},
    'staff-listing-action': {'POST': 'staff'},
    'staff-accounts': {'GET': 'staff'},
    'staff-account': {'GET': 'staff'},
    'staff-account-action': {'POST': 'staff'},
    'staff-species-requests': {'GET': 'staff'},
    'staff-species-request': {'POST': 'staff'},
    'staff-permits': {'GET': 'staff'},
    'staff-permit': {'POST': 'staff'},
    'staff-applications': {'GET': 'staff'},
    'staff-application': {'POST': 'staff'},
    'staff-money': {'GET': 'staff'},
    'staff-money-action': {'POST': 'staff'},
    'staff-banner': {'GET': 'staff', 'PUT': 'staff'},
    'staff-switches': {'GET': 'staff', 'PUT': 'staff'},
    'staff-audit': {'GET': 'staff'},
    'staff-shill-flags': {'GET': 'staff'},
    'staff-shill-flag': {'POST': 'staff'},
    'saved-reply-list': {'GET': 'signed_in', 'POST': 'signed_in'},
    'saved-reply-detail': {'GET': 'owner', 'PUT': 'owner', 'PATCH': 'owner', 'DELETE': 'owner'},
    'seller-away': {'GET': 'signed_in', 'PUT': 'signed_in'},
    'seller-sales': {'GET': 'signed_in'},
    'seller-sales-download': {'GET': 'signed_in'},
    'keeping-profile-list': {'GET': 'public'},
    'keeping-profile-detail': {'GET': 'public'},
    'keeping-quiz': {'POST': 'public'},
    'passport-family': {'GET': 'public'},
    'passport-relatedness': {'GET': 'signed_in'},
    'lost-found-list': {'GET': 'public', 'POST': 'signed_in'},
    'lost-found-detail': {'GET': 'public', 'PUT': 'owner', 'PATCH': 'owner', 'DELETE': 'owner'},
    'lost-found-mine': {'GET': 'signed_in'},
    'lost-found-photo': {'POST': 'owner', 'DELETE': 'owner'},
    'lost-found-replies': {'GET': 'owner', 'POST': 'not_owner'},
    'lost-found-share': {'POST': 'owner'},
    'lost-found-report': {'POST': 'not_owner'},
    'lost-found-watches': {'GET': 'signed_in', 'PUT': 'signed_in'},
    'boarding-offer-list': {'GET': 'public', 'POST': 'signed_in'},
    'boarding-offer-detail': {'GET': 'public', 'PUT': 'owner', 'PATCH': 'owner', 'DELETE': 'owner'},
    'boarding-offer-mine': {'GET': 'signed_in'},
    'boarding-offer-report': {'POST': 'not_owner'},
    'boarding-request-list': {'GET': 'signed_in', 'POST': 'signed_in'},
    'boarding-request-detail': {'GET': 'party'},
    'boarding-request-accept': {'POST': 'party'},
    'boarding-request-decline': {'POST': 'party'},
    'boarding-request-cancel': {'POST': 'party'},
    'repeat-order-list': {'GET': 'signed_in', 'POST': 'signed_in'},
    'repeat-order-detail': {'GET': 'party'},
    'repeat-order-accept': {'POST': 'party'},
    'repeat-order-decline': {'POST': 'party'},
    'repeat-order-pause': {'POST': 'party'},
    'repeat-order-resume': {'POST': 'party'},
    'repeat-order-cancel': {'POST': 'party'},
    'repeat-order-skip': {'POST': 'party'},
    'expo-pickup-list': {'GET': 'public', 'POST': 'signed_in'},
    'expo-pickup-detail': {'DELETE': 'owner'},
}

# Sign-in, registration and token endpoints are public by design; authentication/tests.py covers them.
EXEMPT_PREFIXES = ('/api/v1/auth/',)
EXEMPT_NAMES = {'api-root'}

# Never in a public response (AGENTS.md §3, Privacy).
PRIVATE_KEYS = {
    'contact_info', 'email', 'phone_number', 'personal_id', 'line_id', 'contact_email', 'instagram', 'facebook',
    'line_url', 'line_user_id',
}

REFUSED = (401, 403, 404)
WRITE_METHODS = ('POST', 'PUT', 'PATCH', 'DELETE')


def api_routes():
    """(name, path pattern, methods) for every route under /api/v1/, read from the URLconf."""
    routes = {}

    def walk(patterns, prefix):
        for entry in patterns:
            if isinstance(entry, URLResolver):
                walk(entry.url_patterns, prefix + str(entry.pattern))
                continue
            path = '/' + (prefix + str(entry.pattern)).replace('^', '').replace('$', '')
            if not path.startswith('/api/v1/') or '<format>' in path or entry.name is None:
                continue
            callback = entry.callback
            view = getattr(callback, 'cls', None) or callback.view_class
            if getattr(callback, 'actions', None):
                methods = {method.upper() for method in callback.actions if method in view.http_method_names}
            else:
                methods = {method.upper() for method in view.http_method_names if hasattr(view, method)}
            routes.setdefault(entry.name, (path, set()))[1].update(methods - {'OPTIONS', 'HEAD'})

    walk(get_resolver().url_patterns, '')
    return {name: (path, methods) for name, (path, methods) in routes.items()}


def private_keys_in(data, path='$'):
    """Every PRIVATE_KEYS key anywhere in a JSON document, with where it was found."""
    found = []
    if isinstance(data, dict):
        for key, value in data.items():
            if key in PRIVATE_KEYS:
                found.append(f'{path}.{key}')
            found += private_keys_in(value, f'{path}.{key}')
    elif isinstance(data, list):
        for index, item in enumerate(data):
            found += private_keys_in(item, f'{path}[{index}]')
    return found


class AccessFixtures(APITestCase):
    def setUp(self):
        # Auctions start switched off (features app); the sweep checks who may call them when they're on.
        set_enabled('auctions', True)
        self.owner = self.make_account(
            'owner', account_type='commercial', is_paid_account=True, phone_number='0912345678',
            personal_id='A123456789', line_id='owner-line', contact_email='owner-contact@example.com',
            instagram='@owner_ig', facebook='owner.fb', line_chat_enabled=True,
        )
        self.buyer = self.make_account('buyer')
        self.stranger = self.make_account('stranger')
        self.species = species = Species.objects.create(name='Ball Pythons')
        from post.models import CareSheet
        CareSheet.objects.create(species=species, summary_en='Calm', is_published=True)
        self.live_post = LiveAnimalPost.objects.create(
            account=self.owner, species=species, title='Pied Ball Python', description='Healthy animal',
            contact_info='{"line": "owner-line"}',
        )
        self.equipment_post = EquipmentPost.objects.create(
            account=self.owner, title='Glass tank', description='40 gallons', contact_info='{"line": "owner-line"}',
        )
        self.saved_search = SavedSearch.objects.create(
            account=self.owner, name='Pythons', query='category=live_animal', last_alerted_at=timezone.now(),
        )
        self.auction = self.make_auction(live_animal_post=self.live_post, buy_now_price=Decimal('9000.00'))
        self.inquiry = ContactRequest.objects.create(requester=self.buyer, live_animal_post=self.live_post)
        self.alert = Alert.objects.create(account=self.owner, text={'en': {'title': 'Price drop', 'body': 'Cheaper now'}})
        from wanted.models import WantedAd
        self.wanted_ad = WantedAd.objects.create(account=self.owner, title='Wanted: a gecko')
        from hatches.models import HatchPlan, WaitlistSpot
        self.hatch_plan = HatchPlan.objects.create(account=self.owner, title='Pied x Pied', species=species, female='Pied', male='Pied')
        self.waitlist_spot = WaitlistSpot.objects.create(plan=self.hatch_plan, account=self.buyer)
        from sellertools.models import SavedReply
        self.saved_reply = SavedReply.objects.create(account=self.owner, title='Eating?', body='Yes, weekly on f/t mice.')
        from shop.models import BreedingAnimal
        self.breeding_animal = BreedingAnimal.objects.create(account=self.owner, name='Mango')
        from passports.models import Passport, PassportEntry
        self.passport = Passport.objects.create(owner=self.owner, bred_by=self.owner, species=species, name='BP-01')
        self.passport_entry = PassportEntry.objects.create(
            passport=self.passport, kind='fed', date=timezone.localdate(), recorded_by=self.owner,
        )

        # Lost and found, boarding, feeder repeat orders and expo pickups.
        from lostfound.models import LostFoundPost, LostFoundReply
        self.lost_found = LostFoundPost.objects.create(account=self.owner, kind='lost', animal='Corn snake', city='TPE',
                                                       happened_on=timezone.localdate())
        self.lost_found_reply = LostFoundReply.objects.create(post=self.lost_found, account=self.buyer, message='Seen it')
        from boarding.models import BoardingOffer, BoardingRequest
        self.boarding_offer = BoardingOffer.objects.create(account=self.owner, city='TPE', animal_groups=['snakes'])
        self.boarding_request = BoardingRequest.objects.create(
            offer=self.boarding_offer, owner=self.buyer, animals='Two geckos',
            start_date=timezone.localdate() + timedelta(days=3), end_date=timezone.localdate() + timedelta(days=6),
        )
        from feeders.models import RepeatOrder
        feeders = EquipmentPost.objects.create(account=self.owner, title='Crickets', category='feeders', contact_info='{}')
        self.repeat_order = RepeatOrder.objects.create(buyer=self.buyer, seller=self.owner, equipment_post=feeders,
                                                       title='Crickets', quantity='100', every_days=14, next_due=timezone.localdate())
        from staff.models import Expo
        from deals.models import ExpoPickup
        expo = Expo.objects.create(name_en='Taipei Expo', starts_on=timezone.localdate() + timedelta(days=10))
        self.expo_pickup = ExpoPickup.objects.create(expo=expo, seller=self.owner, live_animal_post=self.live_post)

        # An offer, a reservation and a public question, for the deals routes.
        from deals.models import Deal, ListingQuestion, Offer
        self.offer = Offer.objects.create(
            buyer=self.buyer, seller=self.owner, equipment_post=self.equipment_post, title='Glass tank',
            is_equipment=True, amount=Decimal('800.00'), expires_at=timezone.now() + timedelta(days=1),
        )
        self.deal = Deal.objects.create(
            buyer=self.buyer, seller=self.owner, equipment_post=self.equipment_post, title='Glass tank',
            is_equipment=True, reserved_until=timezone.now() + timedelta(days=3),
        )
        self.question = ListingQuestion.objects.create(asker=self.buyer, live_animal_post=self.live_post, question='Eating well?')

        # A second auction, won by the buyer, for the order routes.
        sold_listing = LiveAnimalPost.objects.create(
            account=self.owner, species=species, title='Albino Ball Python', description='Healthy animal', contact_info='{}',
        )
        sold = self.make_auction(live_animal_post=sold_listing)
        deposit, _ = services.request_deposit(sold, self.buyer)
        services.confirm_deposit(deposit)
        services.place_bid(sold, self.buyer, '5000')
        Auction.objects.filter(pk=sold.pk).update(ends_at=timezone.now() - timedelta(seconds=1))
        services.settle_auction(sold)
        self.order = Order.objects.get(auction=sold)

    @staticmethod
    def make_account(username, **fields):
        return Account.objects.create_user(
            username=username, email=f'{username}@example.com', password='pass12345', **fields,
        )

    def make_auction(self, **fields):
        return Auction.objects.create(
            seller=self.owner, starting_price=Decimal('5000.00'), min_increment=Decimal('100.00'),
            deposit_amount=Decimal('500.00'), currency='TWD', starts_at=timezone.now() - timedelta(minutes=1),
            ends_at=timezone.now() + timedelta(days=3), **fields,
        )

    def object_for(self, name):
        """The owner's object that a detail route is about."""
        if name.startswith('live-animal-'):
            return self.live_post
        if name.startswith('equipment-'):
            return self.equipment_post
        if name.startswith('species-'):
            return self.species
        if name.startswith('saved-search-'):
            return self.saved_search
        if name.startswith('order-'):
            return self.order
        if name.startswith('inquiry-'):
            return self.inquiry
        if name.startswith('seller-'):
            return self.owner
        if name.startswith('alert-'):
            return self.alert
        if name.startswith('wanted-'):
            return self.wanted_ad
        if name.startswith('hatch-plan-'):
            return self.hatch_plan
        if name.startswith('waitlist-spot-'):
            return self.waitlist_spot
        if name.startswith('shop-animal'):
            return self.breeding_animal
        if name.startswith('passport-'):
            return self.passport
        if name.startswith('offer-'):
            return self.offer
        if name.startswith('deal-'):
            return self.deal
        if name.startswith('listing-question-'):
            return self.question
        if name.startswith('buyer-'):
            # Reviewing the owner as a buyer: the owner can't review themselves (not_owner).
            return self.owner
        if name.startswith('saved-reply-'):
            return self.saved_reply
        if name.startswith('keeping-'):
            from keeping.models import KeepingProfile
            return KeepingProfile.objects.order_by('pk').first().species
        if name.startswith('lost-found-'):
            return self.lost_found
        if name.startswith('boarding-offer-'):
            return self.boarding_offer
        if name.startswith('boarding-request-'):
            return self.boarding_request
        if name.startswith('repeat-order-'):
            return self.repeat_order
        if name.startswith('expo-pickup-'):
            return self.expo_pickup
        if name.startswith('gene-'):
            # The gene catalog is seeded by a migration.
            return Gene.objects.order_by('pk').first()
        return self.auction

    def url_for(self, name, path):
        kwargs = {}
        if 'pk>' in path:
            kwargs['pk'] = self.object_for(name).pk
        if '<code>' in path:
            kwargs['code'] = self.object_for(name).code
        if '<entry_id>' in path:
            kwargs['entry_id'] = self.passport_entry.pk
        if '<reply_id>' in path:
            kwargs['reply_id'] = self.lost_found_reply.pk
        # Staff routes name a listing type, money kind or action in the path too.
        if '<str:username>' in path:
            kwargs['username'] = self.object_for(name).username
        if '<str:kind>' in path:
            kwargs['kind'] = 'deposit' if 'money' in name else 'live_animal'
        if '<str:action>' in path:
            kwargs['action'] = {'staff-listing-action': 'hide', 'staff-account-action': 'suspend'}.get(name, 'mark-paid')
        return reverse(name, kwargs=kwargs)

    def call(self, user, method, url):
        self.client.force_authenticate(user)
        return getattr(self.client, method.lower())(url, {}, format='json')


class RouteDeclarationTests(AccessFixtures):
    def test_every_api_route_declares_who_may_call_it(self):
        undeclared = []
        for name, (path, methods) in api_routes().items():
            if name in EXEMPT_NAMES or path.startswith(EXEMPT_PREFIXES):
                continue
            missing = methods - set(ACCESS.get(name, {}))
            if missing:
                undeclared.append(f'{name} {sorted(missing)} ({path})')
        self.assertEqual(undeclared, [], 'Add these routes to ACCESS in common/test_access.py.')

    def test_access_table_has_no_stale_routes(self):
        routes = api_routes()
        stale = [
            f'{name} {method}' for name, rules in ACCESS.items() for method in rules
            if name not in routes or method not in routes[name][1]
        ]
        self.assertEqual(stale, [])


class PermissionSweepTests(AccessFixtures):
    def routes_with(self, *rules):
        for name, (path, methods) in api_routes().items():
            for method in sorted(methods):
                if ACCESS.get(name, {}).get(method) in rules:
                    yield name, method, self.url_for(name, path)

    def test_only_staff_with_a_confirmed_code_reach_the_staff_api(self):
        staff = self.make_account('staffer', is_staff=True)
        open_to_any_staff = {'staff-2fa', 'staff-2fa-setup', 'staff-2fa-verify'}
        for name, method, url in self.routes_with('staff'):
            with self.subTest(route=name, method=method):
                self.assertIn(self.call(None, method, url).status_code, (401, 403))
                self.assertEqual(self.call(self.stranger, method, url).status_code, 403)
                if name not in open_to_any_staff:
                    # Staff, but without the second sign-in step.
                    self.assertEqual(self.call(staff, method, url).status_code, 403)

    def test_anonymous_visitors_cannot_write_or_read_private_data(self):
        for name, method, url in self.routes_with('signed_in', 'owner', 'not_owner', 'party'):
            with self.subTest(route=name, method=method):
                self.assertIn(self.call(None, method, url).status_code, (401, 403))

    def test_anonymous_visitors_can_read_public_routes(self):
        for name, method, url in self.routes_with('public'):
            if method != 'GET':
                continue
            with self.subTest(route=name):
                self.assertEqual(self.call(None, method, url).status_code, 200)

    def test_other_accounts_cannot_touch_the_owners_things(self):
        for name, method, url in self.routes_with('owner', 'party'):
            with self.subTest(route=name, method=method):
                self.assertIn(self.call(self.stranger, method, url).status_code, REFUSED)
        self.live_post.refresh_from_db()
        self.assertEqual(self.live_post.title, 'Pied Ball Python')
        self.assertTrue(SavedSearch.objects.filter(pk=self.saved_search.pk).exists())
        self.assertEqual(Auction.objects.get(pk=self.auction.pk).status, Auction.Status.ACTIVE)

    def test_owners_cannot_contact_report_or_bid_on_their_own_things(self):
        for name, method, url in self.routes_with('not_owner'):
            with self.subTest(route=name, method=method):
                self.assertGreaterEqual(self.call(self.owner, method, url).status_code, 400)

    def test_owners_and_parties_get_past_the_permission_checks(self):
        # Parties first: deleting the owner's listing below also deletes its inquiry.
        for user in (self.owner, self.buyer):
            response = self.call(user, 'GET', reverse('order-detail', kwargs={'pk': self.order.pk}))
            self.assertEqual(response.status_code, 200)
            response = self.call(user, 'GET', reverse('inquiry-detail', kwargs={'pk': self.inquiry.pk}))
            self.assertEqual(response.status_code, 200)
        # Deletes go last so the objects are still there for everything else.
        # Deleting the whole object comes after deleting its parts (a passport's log line, say).
        checks = sorted(self.routes_with('owner'), key=lambda check: (check[1] == 'DELETE', check[0].endswith('-detail')))
        for name, method, url in checks:
            with self.subTest(route=name, method=method):
                self.assertNotIn(self.call(self.owner, method, url).status_code, REFUSED)


class PublicPrivacySweepTests(AccessFixtures):
    def test_public_responses_never_contain_contact_details(self):
        secrets = ['owner@example.com', '0912345678', 'A123456789', 'owner-line', 'owner-contact@example.com',
                   '@owner_ig', 'owner.fb']
        for viewer in (None, self.stranger):
            for name, (path, methods) in api_routes().items():
                if 'GET' not in methods or ACCESS.get(name, {}).get('GET') != 'public':
                    continue
                url = self.url_for(name, path)
                with self.subTest(route=name, viewer=getattr(viewer, 'username', 'anonymous')):
                    response = self.call(viewer, 'GET', url)
                    self.assertEqual(response.status_code, 200)
                    if not response['Content-Type'].startswith('application/json'):
                        # A file (a share photo): only the secrets themselves can leak.
                        for secret in secrets:
                            self.assertNotIn(secret.encode(), response.content)
                        continue
                    body = response.content.decode()
                    self.assertEqual(private_keys_in(json.loads(body)), [])
                    for secret in secrets:
                        self.assertNotIn(secret, body)
