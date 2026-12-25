from django.urls import reverse
from rest_framework.test import APITestCase

from account.models import Account
from post.models import LiveAnimalPost, Species

from .lookup import split_genetics
from .models import Gene, GeneAlias, GeneNameSuggestion


class GeneticsTextTests(APITestCase):
    def test_qualifiers_around_gene_names_are_dropped(self):
        self.assertEqual(split_genetics('Pastel/66% het Pied, pos het Clown'), ['Pastel', 'Pied', 'Clown'])


class GeneCatalogTests(APITestCase):
    def setUp(self):
        self.species = Species.objects.create(name='Test Pythons')
        self.pastel = Gene.objects.create(species=self.species, name='Pastelle', inheritance=Gene.Inheritance.INCOMPLETE_DOMINANT)

    def test_genes_are_listed_per_species_with_their_other_names(self):
        GeneAlias.objects.create(gene=self.pastel, name='粉彩測試')
        response = self.client.get(reverse('gene-list'), {'species': self.species.id})
        self.assertEqual(response.status_code, 200)
        self.assertEqual([(item['name'], item['aliases']) for item in response.data], [('Pastelle', ['粉彩測試'])])

    def test_listings_are_found_by_another_name_of_their_gene(self):
        seller = Account.objects.create_user(username='seller', email='s@example.com', password='pass1234')
        LiveAnimalPost.objects.create(account=seller, species=self.species, title='Nice male', genetics='Pastelle', contact_info='{}')
        GeneAlias.objects.create(gene=self.pastel, name='粉彩測試')
        response = self.client.get(reverse('live-animal-list'), {'search': '粉彩測試'})
        self.assertEqual([item['title'] for item in response.data['results']], ['Nice male'])

    def test_gene_names_are_offered_as_search_suggestions(self):
        response = self.client.get(reverse('search-suggestions'), {'q': 'pastell'})
        self.assertIn('Pastelle', [item['name'] for item in response.data['genes']])


class PairingCalculatorTests(APITestCase):
    def setUp(self):
        self.species = Species.objects.create(name='Test Pythons')
        make = lambda name, inheritance, **extra: Gene.objects.create(species=self.species, name=name, inheritance=inheritance, **extra)
        self.pied = make('Piedx', Gene.Inheritance.RECESSIVE)
        self.pastel = make('Pastelx', Gene.Inheritance.INCOMPLETE_DOMINANT, super_form='Super Pastelx')
        self.mojave = make('Mojavex', Gene.Inheritance.INCOMPLETE_DOMINANT, allele_group='bel', super_form='BELx')
        self.lesser = make('Lesserx', Gene.Inheritance.INCOMPLETE_DOMINANT, allele_group='bel', super_form='BELx')
        self.tangerine = make('Tangerinex', Gene.Inheritance.LINE_BRED)

    def pair(self, parent_a, parent_b):
        return self.client.post(reverse('genetics-pairing'), {'species': self.species.id, 'parent_a': parent_a, 'parent_b': parent_b}, format='json')

    def odds(self, response):
        return {(tuple(item['visual']), tuple((het['gene'], round(het['chance'], 2)) for het in item['het'])): item['fraction'] for item in response.data['outcomes']}

    def test_two_hets_give_a_quarter_visual_and_possible_hets(self):
        response = self.pair([{'gene': self.pied.id, 'state': 'het'}], [{'gene': self.pied.id, 'state': 'het'}])
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.odds(response), {(('Piedx',), ()): '1/4', ((), (('Piedx', 0.67),)): '3/4'})

    def test_two_single_copies_can_make_the_super_form(self):
        response = self.pair([{'gene': self.pastel.id, 'state': 'single'}], [{'gene': self.pastel.id, 'state': 'single'}])
        self.assertEqual(self.odds(response), {(('Pastelx',), ()): '1/2', ((), ()): '1/4', (('Super Pastelx',), ()): '1/4'})

    def test_allelic_genes_combine_into_their_shared_form(self):
        response = self.pair([{'gene': self.mojave.id, 'state': 'single'}], [{'gene': self.lesser.id, 'state': 'single'}])
        self.assertEqual(self.odds(response)[(('BELx',), ())], '1/4')

    def test_possible_hets_count_with_their_chance(self):
        response = self.pair([{'gene': self.pied.id, 'state': 'visual'}], [{'gene': self.pied.id, 'state': 'possible_het', 'chance': 0.5}])
        self.assertEqual(self.odds(response)[(('Piedx',), ())], '1/4')

    def test_line_bred_traits_are_listed_without_odds(self):
        response = self.pair([{'gene': self.tangerine.id, 'state': 'visual'}], [])
        self.assertEqual(response.data['line_bred'], ['Tangerinex'])

    def test_a_gene_of_another_species_is_refused(self):
        other = Gene.objects.create(species=Species.objects.create(name='Other Geckos'), name='Blizzardx', inheritance=Gene.Inheritance.RECESSIVE)
        response = self.pair([{'gene': other.id, 'state': 'het'}], [])
        self.assertEqual(response.status_code, 400)
        self.assertIn('detail', response.data)

    def test_a_state_that_does_not_fit_the_gene_is_refused(self):
        response = self.pair([{'gene': self.pied.id, 'state': 'super'}], [])
        self.assertEqual(response.status_code, 400)


class ChineseGeneNameTests(APITestCase):
    def setUp(self):
        self.species = Species.objects.create(name='Test Pythons')
        self.pastel = Gene.objects.create(
            species=self.species, name='Pastelz', name_zh='粉彩測', inheritance=Gene.Inheritance.INCOMPLETE_DOMINANT,
            super_form='Super Pastelz', super_form_zh='超級粉彩測', notes='Pastelz note', notes_zh='粉彩測備註',
        )
        self.clown = Gene.objects.create(species=self.species, name='Clownz', name_zh='小丑測', inheritance=Gene.Inheritance.RECESSIVE)
        self.seller = Account.objects.create_user(username='seller', email='s@example.com', password='pass1234')

    def pair(self, language, parent_a, parent_b):
        return self.client.post(
            reverse('genetics-pairing'), {'species': self.species.id, 'parent_a': parent_a, 'parent_b': parent_b},
            format='json', HTTP_ACCEPT_LANGUAGE=language,
        )

    def test_the_catalog_lists_chinese_names(self):
        response = self.client.get(reverse('gene-list'), {'species': self.species.id})
        pastel = next(item for item in response.data if item['name'] == 'Pastelz')
        self.assertEqual((pastel['name_zh'], pastel['super_form_zh'], pastel['notes_zh']), ('粉彩測', '超級粉彩測', '粉彩測備註'))

    def test_the_calculator_answers_in_chinese_on_the_chinese_site(self):
        single = [{'gene': self.pastel.id, 'state': 'single'}, {'gene': self.clown.id, 'state': 'het'}]
        response = self.pair('zh-hant', single, [{'gene': self.pastel.id, 'state': 'single'}])
        looks = {look for item in response.data['outcomes'] for look in item['visual']}
        hets = {het['gene'] for item in response.data['outcomes'] for het in item['het']}
        self.assertEqual(looks, {'粉彩測', '超級粉彩測'})
        self.assertEqual(hets, {'小丑測'})
        self.assertEqual(response.data['notes'], ['粉彩測備註'])

    def test_the_calculator_keeps_english_names_in_english(self):
        response = self.pair('en', [{'gene': self.pastel.id, 'state': 'super'}], [])
        self.assertEqual(response.data['outcomes'][0]['visual'], ['Pastelz'])
        self.assertEqual(response.data['notes'], ['Pastelz note'])

    def test_a_gene_without_a_chinese_name_keeps_its_english_one(self):
        enchi = Gene.objects.create(species=self.species, name='Enchiz', inheritance=Gene.Inheritance.INCOMPLETE_DOMINANT)
        response = self.pair('zh-hant', [{'gene': enchi.id, 'state': 'super'}], [{'gene': enchi.id, 'state': 'super'}])
        self.assertEqual(response.data['outcomes'][0]['visual'], ['Super Enchiz'])

    def test_a_chinese_name_is_suggested_as_its_gene(self):
        response = self.client.get(reverse('search-suggestions'), {'q': '粉彩測'})
        self.assertIn({'name': 'Pastelz', 'name_zh': '粉彩測', 'matched': '粉彩測'}, response.data['genes'])

    def test_listings_are_found_by_the_chinese_name_of_their_gene(self):
        LiveAnimalPost.objects.create(account=self.seller, species=self.species, title='Nice male', genetics='Pastelz', contact_info='{}')
        response = self.client.get(reverse('live-animal-list'), {'search': '粉彩測'})
        self.assertEqual([item['title'] for item in response.data['results']], ['Nice male'])

    def test_a_morph_tag_finds_listings_typed_in_chinese(self):
        LiveAnimalPost.objects.create(account=self.seller, species=self.species, title='Typed in Chinese', genetics='粉彩測/het 小丑測', contact_info='{}')
        LiveAnimalPost.objects.create(account=self.seller, species=self.species, title='Other gene', genetics='Clownz', contact_info='{}')
        response = self.client.get(reverse('live-animal-list'), {'genes': 'Pastelz'})
        self.assertEqual([item['title'] for item in response.data['results']], ['Typed in Chinese'])


class SeededChineseNameTests(APITestCase):
    def test_the_starting_catalog_has_taiwanese_names(self):
        # Filled by migration 0003 on the species the starting catalog covers.
        names = dict(Gene.objects.filter(species__name='Ball Pythons').values_list('name', 'name_zh'))
        if not names:
            self.skipTest('the test database has no seeded species')
        self.assertEqual((names['Pastel'], names['Clown'], names['GHI']), ('粉彩', '小丑', ''))


class GeneNameSuggestionTests(APITestCase):
    def setUp(self):
        self.species = Species.objects.create(name='Test Pythons')
        self.pied = Gene.objects.create(species=self.species, name='Piedq', name_zh='派測', inheritance=Gene.Inheritance.RECESSIVE)
        self.keeper = Account.objects.create_user(username='keeper', email='k@example.com', password='pass1234')
        self.url = reverse('gene-name-suggestions', kwargs={'pk': self.pied.pk})

    def test_a_keeper_suggests_a_better_chinese_name(self):
        self.client.force_authenticate(self.keeper)
        response = self.client.post(self.url, {'suggested_name': '  白斑 ', 'note': 'Most sellers write this'})
        self.assertEqual(response.status_code, 201)
        suggestion = GeneNameSuggestion.objects.get()
        self.assertEqual((suggestion.suggested_name, suggestion.shown_name, suggestion.account), ('白斑', '派測', self.keeper))

    def test_sending_again_replaces_the_open_suggestion(self):
        self.client.force_authenticate(self.keeper)
        self.client.post(self.url, {'suggested_name': '白斑'})
        self.client.post(self.url, {'suggested_name': '派'})
        self.assertEqual(list(GeneNameSuggestion.objects.values_list('suggested_name', flat=True)), ['派'])

    def test_an_empty_name_is_refused(self):
        self.client.force_authenticate(self.keeper)
        response = self.client.post(self.url, {'suggested_name': '   '})
        self.assertEqual(response.status_code, 400)
        self.assertIn('suggested_name', response.data)

    def test_signing_in_is_required(self):
        response = self.client.post(self.url, {'suggested_name': '白斑'})
        self.assertEqual(response.status_code, 401)
        self.assertFalse(GeneNameSuggestion.objects.exists())

    def test_staff_can_use_a_suggestion_as_the_gene_name(self):
        from django.contrib.admin.sites import site
        from django.test import RequestFactory
        from .admin import GeneNameSuggestionAdmin
        suggestion = GeneNameSuggestion.objects.create(gene=self.pied, account=self.keeper, suggested_name='白斑')
        admin = GeneNameSuggestionAdmin(GeneNameSuggestion, site)
        admin.message_user = lambda *args, **kwargs: None
        admin.use_name(RequestFactory().post('/'), GeneNameSuggestion.objects.all())
        self.pied.refresh_from_db()
        suggestion.refresh_from_db()
        self.assertEqual((self.pied.name_zh, suggestion.status), ('白斑', GeneNameSuggestion.Status.USED))
