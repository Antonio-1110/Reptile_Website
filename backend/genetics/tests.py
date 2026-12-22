from django.urls import reverse
from rest_framework.test import APITestCase

from account.models import Account
from post.models import LiveAnimalPost, Species

from .lookup import split_genetics
from .models import Gene, GeneAlias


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
