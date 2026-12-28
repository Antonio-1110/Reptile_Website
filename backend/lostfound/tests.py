import shutil
import tempfile
from io import BytesIO

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APITestCase

from account.models import Account
from alerts.models import Alert
from post.models import Report

from .models import LostFoundPost, LostFoundWatch


def make(username, **fields):
    return Account.objects.create_user(username=username, email=f'{username}@example.com', password='pass12345', **fields)


class LostFoundTests(APITestCase):
    def setUp(self):
        self.owner = make('lf_owner', phone_number='0911222333')
        self.finder = make('lf_finder', line_id='finder-line')
        self.neighbour = make('lf_neighbour')

    def post(self, **fields):
        self.client.force_authenticate(self.owner)
        data = {'kind': 'lost', 'animal': 'Albino corn snake, about 1 m', 'city': 'TPE', 'area': '大安區',
                'happened_on': str(timezone.localdate()), **fields}
        return self.client.post(reverse('lost-found-list'), data, format='json')

    def test_a_lost_animal_alerts_keepers_watching_that_city_but_not_others(self):
        LostFoundWatch.objects.create(account=self.neighbour, city='TPE')
        LostFoundWatch.objects.create(account=self.finder, city='KHH')
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.post().status_code, 201)
        self.assertTrue(Alert.objects.filter(account=self.neighbour).exists())
        self.assertFalse(Alert.objects.filter(account=self.finder).exists())

    def test_posts_show_no_contact_details_and_refuse_them_in_text(self):
        post_id = self.post().data['id']
        self.client.force_authenticate(None)
        body = str(self.client.get(reverse('lost-found-detail', args=[post_id])).data)
        self.assertNotIn('0911222333', body)
        self.assertEqual(self.post(description='Call me on 0911222333').status_code, 400)

    def test_contact_details_are_swapped_only_with_the_replier_the_poster_picks(self):
        post_id = self.post().data['id']
        self.client.force_authenticate(self.finder)
        with self.captureOnCommitCallbacks(execute=True):
            self.assertEqual(self.client.post(reverse('lost-found-replies', args=[post_id]), {'message': 'I think I saw it'}, format='json').status_code, 201)
        self.assertIsNone(self.client.get(reverse('lost-found-detail', args=[post_id])).data['my_reply']['contact'])
        self.assertEqual(self.client.get(reverse('lost-found-replies', args=[post_id])).status_code, 403)

        self.client.force_authenticate(self.owner)
        replies = self.client.get(reverse('lost-found-replies', args=[post_id])).data
        self.assertIsNone(replies[0]['contact'])
        shared = self.client.post(reverse('lost-found-share', args=[post_id, replies[0]['id']]))
        self.assertEqual(shared.data['contact']['line'], 'finder-line')

        self.client.force_authenticate(self.finder)
        self.assertEqual(self.client.get(reverse('lost-found-detail', args=[post_id])).data['my_reply']['contact']['phone'], '0911222333')

    def test_one_reply_each_and_none_to_your_own_post(self):
        post_id = self.post().data['id']
        self.assertEqual(self.client.post(reverse('lost-found-replies', args=[post_id]), {'message': 'Mine'}, format='json').status_code, 400)
        self.client.force_authenticate(self.finder)
        self.client.post(reverse('lost-found-replies', args=[post_id]), {'message': 'Seen'}, format='json')
        self.assertEqual(self.client.post(reverse('lost-found-replies', args=[post_id]), {'message': 'Again'}, format='json').status_code, 400)

    def test_reunited_posts_leave_the_list(self):
        post_id = self.post().data['id']
        self.client.patch(reverse('lost-found-detail', args=[post_id]), {'status': 'reunited'}, format='json')
        self.client.force_authenticate(None)
        response = self.client.get(reverse('lost-found-list'))
        self.assertEqual(response.data['count'], 0)

    @override_settings(LOST_FOUND_MAX_OPEN=1)
    def test_a_keeper_has_a_limited_number_of_open_posts(self):
        self.post()
        self.assertEqual(self.post(animal='Another').status_code, 400)

    def test_future_dates_are_refused(self):
        self.assertEqual(self.post(happened_on='2999-01-01').status_code, 400)

    def test_reports_reach_the_staff_queue_against_the_poster(self):
        post_id = self.post().data['id']
        self.client.force_authenticate(self.finder)
        self.client.post(reverse('lost-found-report', args=[post_id]), {'reason': 'scam'}, format='json')
        report = Report.objects.get(reporter=self.finder)
        self.assertEqual(report.reported_account, self.owner)
        self.assertIn('Lost and found', report.details)

    def test_watches_are_set_as_a_list_of_cities(self):
        self.client.force_authenticate(self.neighbour)
        response = self.client.put(reverse('lost-found-watches'), {'cities': ['TPE', 'NWT']}, format='json')
        self.assertEqual(response.data['cities'], ['NWT', 'TPE'])
        response = self.client.put(reverse('lost-found-watches'), {'cities': ['TPE']}, format='json')
        self.assertEqual(response.data['cities'], ['TPE'])
        self.assertEqual(self.client.put(reverse('lost-found-watches'), {'cities': ['XXX']}, format='json').status_code, 400)

    def test_the_poster_adds_a_photo(self):
        media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media, True)
        buffer = BytesIO()
        Image.new('RGB', (40, 40), 'green').save(buffer, format='PNG')
        with override_settings(MEDIA_ROOT=media):
            post_id = self.post().data['id']
            upload = SimpleUploadedFile('snake.png', buffer.getvalue(), content_type='image/png')
            response = self.client.post(reverse('lost-found-photo', args=[post_id]), {'photo': upload}, format='multipart')
        self.assertEqual(response.status_code, 200)
        self.assertTrue(response.data['photo'].endswith('.webp'))
        self.assertTrue(LostFoundPost.objects.get(pk=post_id).photo)
