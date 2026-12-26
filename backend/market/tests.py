from datetime import timedelta
from decimal import Decimal
from unittest import mock

from django.core.management import call_command
from django.test import TestCase, override_settings
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account
from post import species as species_catalog
from post.models import EquipmentPost, LiveAnimalPost, SavedSearch, Species, SpeciesAlias, SpeciesRequest

from . import searches, services
from .models import ListingDayView, ListingEvent, SearchCondition, SearchDemand

LIVE_URL = '/api/v1/posts/live-animals/'
BROWSER = 'Mozilla/5.0 (Macintosh) Safari/605.1'
# A real cache for the tests that check a visitor is counted once a day (the suite's cache stores nothing).
LOCMEM = {'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache', 'LOCATION': 'market-tests'}}


def make_account(username, **extra):
    return Account.objects.create_user(username=username, email=f'{username}@example.com', password='pass1234', **extra)


def make_animal(account, species, **extra):
    fields = {'title': 'Ball python', 'description': 'Healthy', 'price': Decimal('3000'), 'location': 'TPE',
              'contact_info': '', 'species': species, 'sex': '0.1', 'life_stage': 'adult', **extra}
    return LiveAnimalPost.objects.create(account=account, **fields)


def events(post, kind=None):
    rows = ListingEvent.objects.filter(listing_type=services.listing_type(post), listing_id=post.pk)
    return rows.filter(kind=kind) if kind else rows


class ListingEventTests(TestCase):
    def setUp(self):
        self.seller = make_account('seller')
        self.pythons = Species.objects.get_or_create(name='Ball Python')[0]

    def test_new_listing_is_recorded_with_its_details(self):
        post = make_animal(self.seller, self.pythons)
        event = events(post).get()
        self.assertEqual(event.kind, ListingEvent.Kind.LISTED)
        self.assertEqual((event.species, event.price, event.sex, event.life_stage, event.location),
                         (self.pythons, Decimal('3000'), '0.1', 'adult', 'TPE'))
        self.assertEqual((event.seller, event.seller_kind), (self.seller, 'hobbyist'))

    def test_price_changes_and_status_changes_are_recorded(self):
        post = make_animal(self.seller, self.pythons)
        post.price = Decimal('2500')
        post.save()
        post.status = LiveAnimalPost.Status.RESERVED
        post.save()
        post.status = LiveAnimalPost.Status.SOLD
        post.save(update_fields=['status', 'updated_at'])
        kinds = list(events(post).order_by('id').values_list('kind', flat=True))
        self.assertEqual(kinds, ['listed', 'price_changed', 'reserved', 'sold'])
        change = events(post, 'price_changed').get()
        self.assertEqual((change.previous_price, change.price), (Decimal('3000'), Decimal('2500')))

    def test_edits_that_change_neither_price_nor_status_add_nothing(self):
        post = make_animal(self.seller, self.pythons)
        post.title = 'Lovely ball python'
        post.save()
        post.save(update_fields=['title', 'updated_at'])
        self.assertEqual(events(post).count(), 1)

    def test_history_outlives_a_deleted_listing(self):
        post = make_animal(self.seller, self.pythons)
        buyer = make_account('buyer')
        post.favorites.create(account=buyer)
        post.contact_requests.create(requester=buyer)
        post_id = post.pk
        post.delete()
        kinds = set(ListingEvent.objects.filter(listing_id=post_id).values_list('kind', flat=True))
        self.assertEqual(kinds, {'listed', 'favorited', 'inquired', 'deleted'})

    def test_deleting_an_account_or_species_with_listings_still_works(self):
        post = make_animal(self.seller, self.pythons)
        self.seller.delete()
        listed = ListingEvent.objects.get(listing_id=post.pk, kind='listed')
        self.assertIsNone(listed.seller)
        self.assertEqual(listed.seller_kind, 'hobbyist')  # still known, without the account

        other = make_account('other')
        geckos = Species.objects.get_or_create(name='Leopard Gecko')[0]
        gecko = make_animal(other, geckos)
        geckos.delete()
        self.assertTrue(ListingEvent.objects.filter(listing_id=gecko.pk, kind='deleted').exists())

    @override_settings(MARKET_HOUSE_USERNAMES={'tony'})
    def test_the_sites_own_stock_is_tagged_house(self):
        post = make_animal(make_account('tony'), self.pythons)
        self.assertEqual(events(post).get().seller_kind, 'house')

    def test_listings_waiting_on_a_species_review_get_it_once_approved(self):
        species_request = SpeciesRequest.objects.create(name='Royal python')
        post = LiveAnimalPost.objects.create(account=self.seller, title='?', description='?', contact_info='',
                                             species_request=species_request)
        self.assertIsNone(events(post).get().species)
        species_catalog.approve(species_request, self.pythons, make_account('staff', is_staff=True))
        self.assertEqual(events(post).get().species, self.pythons)

    def test_a_known_sale_price_goes_on_the_sale(self):
        post = make_animal(self.seller, self.pythons)
        post.status = LiveAnimalPost.Status.SOLD
        post.save()
        services.record_sale_price(post, Decimal('2800'))
        self.assertEqual(events(post, 'sold').get().sale_price, Decimal('2800'))

    def test_equipment_is_recorded_with_its_category(self):
        item = EquipmentPost.objects.create(account=self.seller, title='Tank', description='90cm', contact_info='',
                                            category='enclosure', price=Decimal('1500'))
        event = events(item).get()
        self.assertEqual((event.listing_type, event.category, event.species), ('equipment', 'enclosure', None))


class ListingEventApiTests(APITestCase):
    def setUp(self):
        self.seller = make_account('seller')
        self.buyer = make_account('buyer')
        self.pythons = Species.objects.get_or_create(name='Ball Python')[0]
        self.post = make_animal(self.seller, self.pythons)

    def test_saving_and_asking_about_a_listing_are_recorded(self):
        self.client.force_authenticate(self.buyer)
        self.client.post(f'{LIVE_URL}{self.post.pk}/favorite/')
        self.client.post(f'{LIVE_URL}{self.post.pk}/contact/')
        self.assertEqual(events(self.post, 'favorited').count(), 1)
        self.assertEqual(events(self.post, 'inquired').count(), 1)

    def test_a_failing_statistic_never_fails_the_sellers_edit(self):
        self.client.force_authenticate(self.seller)
        with mock.patch.object(ListingEvent.objects, 'create', side_effect=RuntimeError('boom')), \
                self.assertLogs('market.services', 'ERROR'):
            response = self.client.patch(f'{LIVE_URL}{self.post.pk}/', {'price': '2000'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.post.refresh_from_db()
        self.assertEqual(self.post.price, Decimal('2000'))


@override_settings(CACHES=LOCMEM)
class ListingViewTests(APITestCase):
    def setUp(self):
        from django.core.cache import cache
        cache.clear()
        self.seller = make_account('seller')
        self.pythons = Species.objects.get_or_create(name='Ball Python')[0]
        self.post = make_animal(self.seller, self.pythons)

    def open(self, user=None, agent=BROWSER, ip='1.2.3.4'):
        self.client.force_authenticate(user)
        return self.client.get(f'{LIVE_URL}{self.post.pk}/', HTTP_USER_AGENT=agent, REMOTE_ADDR=ip)

    def views(self):
        row = ListingDayView.objects.filter(listing_id=self.post.pk).first()
        return row.views if row else 0

    def test_each_visitor_counts_once_a_day(self):
        self.assertEqual(self.open().status_code, 200)
        self.open()
        self.open(ip='5.6.7.8')
        self.open(user=make_account('buyer'))
        self.open(user=Account.objects.get(username='buyer'))
        self.assertEqual(self.views(), 3)
        self.assertEqual(ListingDayView.objects.get().species, self.pythons)

    def test_the_owner_crawlers_and_hidden_listings_dont_count(self):
        self.open(user=self.seller)
        self.open(agent='Googlebot/2.1')
        self.open(agent='')
        self.post.is_hidden = True
        self.post.save()
        self.open(user=make_account('staff', is_staff=True))
        self.assertEqual(self.views(), 0)


class SearchConditionTests(TestCase):
    def setUp(self):
        self.pythons = Species.objects.get_or_create(name='Ball Python')[0]
        for alias in ('球蟒', 'Royal Python'):
            SpeciesAlias.objects.update_or_create(name=alias, defaults={'species': self.pythons})

    def condition(self, **params):
        return searches.condition_from_query('live_animal', params)

    def test_the_same_wish_phrased_differently_is_one_condition(self):
        by_text = self.condition(search='Pied ball python', sex='0.1')
        by_filter = self.condition(species=str(self.pythons.pk), search='pied', sex='0.1')
        by_alias = self.condition(search='royal python PIED', sex='0.1')
        self.assertEqual(by_text, {'type': 'live_animal', 'species': self.pythons.pk, 'sex': ['0.1'], 'words': ['pied']})
        self.assertEqual(searches.condition_key(by_text), searches.condition_key(by_filter))
        self.assertEqual(by_text, by_alias)

    def test_chinese_words_that_run_together_are_split(self):
        self.assertEqual(self.condition(search='白化球蟒'), {'type': 'live_animal', 'species': self.pythons.pk, 'words': ['白化']})

    def test_prices_and_places_go_into_coarse_buckets(self):
        condition = self.condition(species=str(self.pythons.pk), price_max='10000', location='TPE,NWT,KHH')
        self.assertEqual((condition['price'], condition['regions']), ('5k-10k', ['north', 'south']))
        self.assertEqual(self.condition(species=str(self.pythons.pk), price_min='10000')['price'], '10k-30k')

    def test_sorting_paging_and_unknown_values_ask_for_nothing(self):
        self.assertIsNone(self.condition(ordering='-price', page='1', sex='dragon'))

    def test_words_that_match_no_species_are_kept_for_staff(self):
        self.assertEqual(self.condition(search='Uroplatus'), {'type': 'live_animal', 'words': ['uroplatus']})

    def test_a_search_also_counts_toward_broader_conditions(self):
        condition = self.condition(species=str(self.pythons.pk), sex='0.1', search='pied', price_max='5000')
        self.assertEqual(searches.rollups(condition), [
            {'type': 'live_animal', 'species': self.pythons.pk, 'sex': ['0.1']},
            {'type': 'live_animal', 'species': self.pythons.pk},
        ])


class SearchDemandTests(APITestCase):
    def setUp(self):
        self.pythons = Species.objects.get_or_create(name='Ball Python')[0]
        self.seller = make_account('seller')
        make_animal(self.seller, self.pythons, genetics='Pied')

    def search(self, user=None, expected=200, **params):
        self.client.force_authenticate(user)
        response = self.client.get(LIVE_URL, params, HTTP_USER_AGENT=BROWSER)
        self.assertEqual(response.status_code, expected)
        return response

    def exact(self):
        return SearchDemand.objects.filter(rollup=False)

    def test_each_account_counts_once_however_often_it_searches(self):
        alice, bob = make_account('alice'), make_account('bob')
        self.search(alice, species=self.pythons.pk, sex='0.1', search='pied')
        self.search(alice, search='pied ball python', sex='0.1')
        self.search(bob, search='Ball python pied', sex='0.1')
        condition = SearchCondition.objects.get(filters__words=['pied'])
        self.assertEqual(condition.demand.filter(rollup=False).count(), 2)
        self.assertEqual(set(condition.demand.values_list('results', flat=True)), {1})
        self.assertTrue(all(condition.demand.values_list('signed_in', flat=True)))

    def test_broader_conditions_count_distinct_searchers_too(self):
        alice = make_account('alice')
        self.search(alice, species=self.pythons.pk, search='pied')
        self.search(alice, species=self.pythons.pk, search='albino')
        species_only = SearchCondition.objects.get(filters={'species': self.pythons.pk})
        self.assertEqual(species_only.demand.count(), 1)
        self.assertTrue(species_only.demand.get().rollup)
        self.search(alice, species=self.pythons.pk)
        self.assertFalse(species_only.demand.get().rollup)  # now also searched for exactly

    def test_searches_that_find_nothing_are_kept_with_zero_results(self):
        self.search(make_account('alice'), species=self.pythons.pk, search='lavender')
        self.assertEqual(self.exact().get().results, 0)

    def test_signed_out_searches_are_counted_separately(self):
        self.search(species=self.pythons.pk)
        self.assertFalse(self.exact().get().signed_in)

    def test_scrolling_seller_pages_and_plain_browsing_are_not_searches(self):
        self.search(make_account('alice'), species=self.pythons.pk, page=2, expected=404)  # only one page here
        self.search(make_account('bob'), species=self.pythons.pk, seller=self.seller.pk)
        self.search(make_account('carol'), ordering='-price')
        self.assertFalse(SearchDemand.objects.exists())

    def test_saving_a_search_counts_as_demand(self):
        alice = make_account('alice')
        self.client.force_authenticate(alice)
        response = self.client.post('/api/v1/posts/saved-searches/',
                                    {'name': 'Pied', 'query': f'species={self.pythons.pk}&search=pied'}, format='json')
        self.assertEqual(response.status_code, 201)
        saved = self.exact().get()
        self.assertEqual((saved.kind, saved.condition.filters), ('saved', {'species': self.pythons.pk, 'words': ['pied']}))


class BackfillTests(TestCase):
    def test_backfill_rebuilds_history_once(self):
        seller = make_account('seller')
        pythons = Species.objects.get_or_create(name='Ball Python')[0]
        post = make_animal(seller, pythons, status=LiveAnimalPost.Status.SOLD)
        post.favorites.create(account=make_account('buyer'))
        SavedSearch.objects.create(account=seller, name='Pythons', query=f'species={pythons.pk}',
                                   last_alerted_at=timezone.now() - timedelta(days=1))
        # As if these existed before recording started.
        ListingEvent.objects.all().delete()
        SearchDemand.objects.all().delete()

        call_command('backfill_market_events', stdout=mock.Mock())
        call_command('backfill_market_events', stdout=mock.Mock())

        kinds = sorted(events(post).values_list('kind', flat=True))
        self.assertEqual(kinds, ['favorited', 'listed', 'sold'])
        self.assertTrue(all(events(post).values_list('backfilled', flat=True)))
        self.assertEqual(events(post, 'listed').get().happened_at, post.created_at)
        self.assertEqual(SearchDemand.objects.filter(kind='saved').count(), 1)

    def test_a_saved_equipment_search_is_demand_for_equipment(self):
        SavedSearch.objects.create(account=make_account('keeper'), name='Heat', listing_type='equipment',
                                   query='category=heating', last_alerted_at=timezone.now())
        condition = SearchDemand.objects.get(kind='saved', rollup=False).condition
        self.assertEqual((condition.listing_type, condition.filters), ('equipment', {'category': ['heating']}))
