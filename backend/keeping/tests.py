from django.urls import reverse
from rest_framework.test import APITestCase

from account.models import Account
from post.models import LiveAnimalPost, Species

from .models import KeepingProfile

ANSWERS = {
    'experience': 'none', 'space': 'small', 'budget': 'mid', 'handling': 'sometimes', 'active': 'any',
    'years': 'long', 'foods': ['insects', 'rodents', 'plants'],
}


class KeepingProfileTests(APITestCase):
    def test_the_common_species_come_with_a_setup_cost_and_yearly_food(self):
        species = Species.objects.get(name='Leopard Geckos')
        response = self.client.get(reverse('keeping-profile-detail', args=[species.pk]))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['species_name'], 'Leopard Geckos')
        self.assertGreater(response.data['setup_low'], 0)
        self.assertGreaterEqual(response.data['setup_high'], response.data['setup_low'])
        self.assertIn('enclosure', [item['category'] for item in response.data['setup_items']])

    def test_setup_items_are_named_in_chinese_on_the_chinese_site(self):
        species = Species.objects.get(name='Leopard Geckos')
        response = self.client.get(reverse('keeping-profile-detail', args=[species.pk]), HTTP_ACCEPT_LANGUAGE='zh-hant')
        self.assertIn('飼養箱', response.data['setup_items'][0]['item'])

    def test_unpublished_profiles_are_left_out(self):
        species = Species.objects.get(name='Leopard Geckos')
        KeepingProfile.objects.filter(species=species).update(is_published=False)
        self.assertEqual(self.client.get(reverse('keeping-profile-detail', args=[species.pk])).status_code, 404)


class QuizTests(APITestCase):
    def quiz(self, **answers):
        return self.client.post(reverse('keeping-quiz'), {**ANSWERS, **answers}, format='json')

    def names(self, response):
        return [match['species_name'] for match in response.data['results']]

    def test_a_first_time_keeper_with_little_room_gets_small_beginner_species(self):
        response = self.quiz()
        self.assertEqual(response.status_code, 200)
        names = self.names(response)
        self.assertIn('Leopard Geckos', names)
        self.assertNotIn('Sulcata Tortoises', names)  # experts only, and needs a room
        self.assertNotIn('Bearded Dragons', names)  # needs a large enclosure
        self.assertTrue(all(match['level'] != 'advanced' for match in response.data['results']))

    def test_foods_the_keeper_wont_handle_rule_species_out(self):
        names = self.names(self.quiz(foods=['plants'], space='large', budget='high'))
        self.assertNotIn('Ball Pythons', names)
        self.assertNotIn('Leopard Geckos', names)
        self.assertIn('Russian Tortoises', names)

    def test_each_match_says_why_and_how_many_are_for_sale(self):
        seller = Account.objects.create_user(username='q_seller', email='q@example.com', password='pass12345')
        species = Species.objects.get(name='Leopard Geckos')
        LiveAnimalPost.objects.create(account=seller, species=species, title='Leo', description='x', contact_info='{}')
        match = next(m for m in self.quiz().data['results'] if m['species_name'] == 'Leopard Geckos')
        self.assertEqual(match['for_sale'], 1)
        self.assertIn('beginner', match['reasons'])
        self.assertIn('fitsSpace', match['reasons'])

    def test_answers_outside_the_choices_are_refused(self):
        self.assertEqual(self.quiz(space='castle').status_code, 400)
