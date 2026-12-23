from django.db import connection
from django.urls import reverse
from rest_framework.test import APITestCase
from unittest import skipUnless

from account.models import Account
from . import search
from .models import EquipmentPost, LiveAnimalPost, Species, SpeciesAlias


def make_animal(account, species, title, **fields):
    fields = {'description': '', **fields}
    return LiveAnimalPost.objects.create(account=account, species=species, title=title, contact_info='{}', **fields)


def titles(response):
    return sorted(item['title'] for item in response.data['results'])


class SearchTokenTests(APITestCase):
    def test_chinese_is_indexed_as_characters_and_neighbouring_pairs(self):
        self.assertEqual(search.tokens('黃金球蟒'), ['黃', '金', '球', '蟒', '黃金', '金球', '球蟒'])

    def test_variant_and_full_width_characters_are_normalised(self):
        self.assertEqual(search.normalize('ＰＡＳＴＥＬ 黄金 臺北'), 'pastel 黃金 台北')

    def test_a_query_needs_every_pair_of_a_chinese_word_and_prefixes_latin_words(self):
        self.assertEqual(search.query_terms('球蟒 Pas'), [('球蟒', False), ('pas', True)])
        self.assertEqual(search.query_terms('蛇'), [('蛇', False)])


class ListingSearchTests(APITestCase):
    def setUp(self):
        LiveAnimalPost.objects.all().delete()
        EquipmentPost.objects.all().delete()
        self.seller = Account.objects.create_user(username='seller', email='seller@example.com', password='pass1234')
        self.ball = Species.objects.create(name='Test Pythons')
        SpeciesAlias.objects.create(species=self.ball, name='測試蟒')
        self.gecko = Species.objects.create(name='Test Geckos')

    def search(self, text, **params):
        response = self.client.get(reverse('live-animal-list'), {'search': text, **params})
        self.assertEqual(response.status_code, 200)
        return response

    def test_a_chinese_word_inside_a_longer_title_is_found(self):
        make_animal(self.seller, self.gecko, '超美黃金豹紋守宮')
        make_animal(self.seller, self.gecko, '黃色守宮')
        self.assertEqual(titles(self.search('黃金')), ['超美黃金豹紋守宮'])

    def test_simplified_characters_find_traditional_listings(self):
        make_animal(self.seller, self.gecko, '黃金守宮')
        self.assertEqual(titles(self.search('黄金')), ['黃金守宮'])

    def test_latin_words_match_by_prefix_and_ignore_case(self):
        make_animal(self.seller, self.ball, 'Pastel Clown', genetics='Pastel/Clown')
        make_animal(self.seller, self.ball, 'Normal')
        self.assertEqual(titles(self.search('PAS')), ['Pastel Clown'])

    def test_species_aliases_find_listings_and_follow_alias_changes(self):
        make_animal(self.seller, self.ball, 'Het pied female')
        self.assertEqual(titles(self.search('測試蟒')), ['Het pied female'])
        SpeciesAlias.objects.create(species=self.ball, name='試驗蟒')
        self.assertEqual(titles(self.search('試驗蟒')), ['Het pied female'])

    def test_every_word_must_match(self):
        make_animal(self.seller, self.ball, 'Pastel male')
        make_animal(self.seller, self.ball, 'Pied male')
        self.assertEqual(titles(self.search('pastel male')), ['Pastel male'])

    def test_descriptions_are_searched(self):
        make_animal(self.seller, self.gecko, 'Gecko', description='Eats crickets well')
        self.assertEqual(titles(self.search('crickets')), ['Gecko'])

    def test_editing_a_listing_updates_what_finds_it(self):
        post = make_animal(self.seller, self.gecko, 'Tangerine')
        post.title = 'Blizzard'
        post.save(update_fields=['title'])
        self.assertEqual(titles(self.search('blizzard')), ['Blizzard'])
        self.assertEqual(titles(self.search('tangerine')), [])

    def test_equipment_is_searched_by_title_and_description(self):
        EquipmentPost.objects.create(account=self.seller, title='保溫燈', description='100W', contact_info='{}')
        response = self.client.get(reverse('equipment-list'), {'search': '保溫'})
        self.assertEqual([item['title'] for item in response.data['results']], ['保溫燈'])

    @skipUnless(connection.vendor == 'postgresql', 'ranking needs Postgres full-text search')
    def test_best_match_puts_title_matches_above_description_matches(self):
        make_animal(self.seller, self.gecko, 'Gecko', description='Comes with a pastel ball python friend')
        make_animal(self.seller, self.ball, 'Pastel Ball Python')
        response = self.search('pastel', ordering='relevance')
        self.assertEqual([item['title'] for item in response.data['results']], ['Pastel Ball Python', 'Gecko'])


class SearchSuggestionTests(APITestCase):
    def setUp(self):
        self.ball = Species.objects.get(name='Ball Pythons')

    def suggest(self, text):
        response = self.client.get(reverse('search-suggestions'), {'q': text})
        self.assertEqual(response.status_code, 200)
        return response.data

    def test_names_starting_with_the_text_are_suggested(self):
        data = self.suggest('ball pyt')
        self.assertIn(self.ball.id, [item['id'] for item in data['species']])
        self.assertIsNone(data['did_you_mean'])

    def test_a_close_spelling_is_offered_when_nothing_matches(self):
        data = self.suggest('ball pythosn')
        self.assertIn(data['did_you_mean'], ['Ball Python', 'Ball Pythons'])
        self.assertEqual([item['id'] for item in data['species']], [self.ball.id])

    def test_empty_text_suggests_nothing(self):
        self.assertEqual(self.suggest('  '), {'species': [], 'genes': [], 'did_you_mean': None})


class ListingFacetTests(APITestCase):
    def setUp(self):
        LiveAnimalPost.objects.all().delete()
        self.seller = Account.objects.create_user(username='seller', email='seller@example.com', password='pass1234')
        self.ball = Species.objects.create(name='Test Pythons')
        self.gecko = Species.objects.create(name='Test Geckos')
        make_animal(self.seller, self.ball, 'A', location='TPE', price=2000)
        make_animal(self.seller, self.ball, 'B', location='NWT', price=50000)
        make_animal(self.seller, self.gecko, 'C', location='TPE', price=800)
        make_animal(self.seller, self.gecko, 'Sold', location='TPE', status='sold')
        make_animal(self.seller, self.gecko, 'Hidden', location='TPE', is_hidden=True)

    def test_counts_leave_out_sold_and_hidden_listings(self):
        data = self.client.get(reverse('live-animal-facets')).data
        self.assertEqual(data['total'], 3)
        self.assertEqual(data['species'], {'Test Pythons': 2, 'Test Geckos': 1})
        self.assertEqual(data['price'], {'-1000': 1, '1000-3000': 1, '3000-10000': 0, '10000-30000': 0, '30000-': 1})

    def test_a_facet_ignores_its_own_filter_but_follows_the_others(self):
        data = self.client.get(reverse('live-animal-facets'), {'location': 'TPE'}).data
        self.assertEqual(data['location'], {'TPE': 2, 'NWT': 1})
        self.assertEqual(data['species'], {'Test Pythons': 1, 'Test Geckos': 1})
        self.assertEqual(data['total'], 2)


class StaffPickFilterTests(APITestCase):
    def test_staff_pick_filter_lists_only_picked_listings(self):
        seller = Account.objects.create_user(username='picker', email='picker@example.com', password='pass12345')
        species = Species.objects.create(name='Test Picks')
        picked = LiveAnimalPost.objects.create(account=seller, species=species, title='Picked', contact_info='{}', is_staff_pick=True)
        LiveAnimalPost.objects.create(account=seller, species=species, title='Not picked', contact_info='{}')
        response = self.client.get(reverse('live-animal-list'), {'staff_pick': 'true'})
        self.assertEqual([item['id'] for item in response.data['results']], [picked.id])
