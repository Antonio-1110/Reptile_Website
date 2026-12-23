from django.urls import reverse
from rest_framework.test import APITestCase

from account.models import Account
from post.models import LiveAnimalPost, Species

from .contact_text import find_contact_details

ERROR = 'Remove the phone number'


class FindContactDetailsTests(APITestCase):
    def test_finds_phone_numbers_however_they_are_written(self):
        for text in ['Call 0912-345-678', '０９１２ ３４５ ６７８', '電話 02 2345 6789', '+886 912 345 678', 'gecko0912345678']:
            with self.subTest(text=text):
                self.assertEqual(find_contact_details(text), ['phone'])

    def test_finds_emails_line_ids_and_social_handles(self):
        cases = {
            'mail me: joe@gmail.com': ['email'], 'joe(at)gmail.com': ['email'],
            '加賴 abc123': ['line'], 'LINE ID: gecko': ['line'], 'line: geckofarm': ['line'],
            'https://line.me/ti/p/abc': ['line'], 'IG: geckofarm': ['social'], 'instagram.com/gecko': ['social'],
            'IG @geckofarm': ['social'], 'instagram @geckofarm': ['social'], 'follow @geckofarm': ['social'],
            'LINE me: amy88': ['line'], '賴我：amy88': ['line'], '賴 @geckofarm': ['line', 'social'], 'line @abc123': ['line', 'social'],
        }
        for text, kinds in cases.items():
            with self.subTest(text=text):
                self.assertEqual(find_contact_details(text), kinds)

    def test_leaves_ordinary_listing_text_alone(self):
        for text in [
            'Line bred for 5 generations', 'Blood line: Pastel', 'NT$12000, hatched 2026-12-01', '20261223',
            'Weight 120 g, 3 years', 'Price 4500 - 5000', 'Online only', '', None, 'Two @ NT$3000', 'a@b',
        ]:
            with self.subTest(text=text):
                self.assertEqual(find_contact_details(text), [])


class PublicTextRefusesContactDetailsTests(APITestCase):
    def setUp(self):
        self.user = Account.objects.create_user(username='keeper', email='keeper@example.com', password='pass12345')
        self.species = Species.objects.create(name='Leopard Geckos')
        self.client.force_authenticate(self.user)

    def assert_refused(self, response, field):
        self.assertEqual(response.status_code, 400, response.data)
        self.assertIn(ERROR, str(response.data[field]))

    def test_listing_title_and_description(self):
        url = reverse('live-animal-list')
        base = {'title': 'Gecko', 'description': 'Healthy', 'species': self.species.pk, 'location': 'TPE', 'price': 100}
        self.assert_refused(self.client.post(url, {**base, 'description': 'LINE ID: gecko'}, format='json'), 'description')
        self.assert_refused(self.client.post(url, {**base, 'title': 'Gecko 0912345678'}, format='json'), 'title')
        self.assertFalse(LiveAnimalPost.objects.exists())
        self.assertEqual(self.client.post(url, base, format='json').status_code, 201)

    def test_editing_a_listing_is_checked_too(self):
        post = LiveAnimalPost.objects.create(account=self.user, species=self.species, title='Gecko', contact_info='{}')
        response = self.client.patch(reverse('live-animal-detail', args=[post.pk]), {'description': 'joe@gmail.com'}, format='json')
        self.assert_refused(response, 'description')

    def test_wanted_ads_hatch_plans_shop_pages_and_passports(self):
        self.assert_refused(self.client.post('/api/v1/wanted/', {'title': 'Want a gecko', 'description': '加賴 abc123'}, format='json'), 'description')
        self.assert_refused(self.client.post('/api/v1/hatch-plans/', {
            'title': 'Pied x Pied', 'species': self.species.pk, 'description': 'IG: geckofarm',
        }, format='json'), 'description')
        self.assert_refused(self.client.patch('/api/v1/account/shop/', {'story': 'Call 0912 345 678'}, format='json'), 'story')
        self.assert_refused(self.client.post('/api/v1/passports/', {'name': 'Mango', 'care_notes': 'line: geckofarm'}, format='json'), 'care_notes')

    def test_the_public_profile_fields_but_not_the_contact_fields(self):
        url = '/api/v1/account/profile/'
        self.assert_refused(self.client.patch(url, {'bio': 'Text me 0912345678'}, format='json'), 'bio')
        response = self.client.patch(url, {'phone_number': '0912345678', 'line_id': 'geckofarm'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)

    def test_usernames(self):
        self.client.force_authenticate(None)
        response = self.client.post(reverse('jwt-register'), {
            'username': 'gecko0912345678', 'email': 'new@example.com', 'password': 'pass12345word',
        }, format='json')
        self.assert_refused(response, 'username')



class FindContactDetailsCommandTests(APITestCase):
    def test_lists_text_saved_before_the_check_without_changing_it(self):
        from io import StringIO

        from django.core.management import call_command

        user = Account.objects.create_user(username='old_seller', email='old@example.com', password='pass12345')
        species = Species.objects.create(name='Corn Snakes')
        post = LiveAnimalPost.objects.create(account=user, species=species, title='Corn', description='LINE ID: corn', contact_info='{}')
        out = StringIO()
        call_command('find_contact_details', stdout=out)
        self.assertIn(f'post.LiveAnimalPost #{post.pk} description: line', out.getvalue())
        self.assertIn('1 field(s) found.', out.getvalue())
        post.refresh_from_db()
        self.assertEqual(post.description, 'LINE ID: corn')
