from django.urls import reverse
from rest_framework.test import APITestCase

from account.models import Account

from .models import ContactRequest, LiveAnimalPost, Species


class FeedingVideoRequestTests(APITestCase):
    """Videos aren't uploaded to the site: a buyer asks for one in their inquiry and the seller sends it off-site."""

    def setUp(self):
        self.seller = Account.objects.create_user(username='vseller', email='vs@example.com', password='pass1234')
        self.buyer = Account.objects.create_user(username='vbuyer', email='vb@example.com', password='pass1234')
        self.post = LiveAnimalPost.objects.create(
            account=self.seller, species=Species.objects.create(name='Corn Snakes'), title='Amel corn', description='d',
            contact_info='{}',
        )
        self.url = reverse('live-animal-contact', args=[self.post.id])
        self.client.force_authenticate(self.buyer)

    def test_a_buyer_can_ask_for_a_feeding_video_and_the_seller_sees_it(self):
        self.assertEqual(self.client.post(self.url, {'wants_video': True}, format='json').status_code, 200)
        self.assertTrue(ContactRequest.objects.get().wants_video)
        self.assertTrue(self.client.get(self.url).data['wants_video'])
        self.client.force_authenticate(self.seller)
        row = self.client.get(reverse('inquiry-list'), {'role': 'seller'}).data['results'][0]
        self.assertTrue(row['wants_video'])

    def test_a_plain_inquiry_asks_for_no_video(self):
        self.client.post(self.url)
        self.assertFalse(ContactRequest.objects.get().wants_video)

    def test_asking_later_reopens_a_replied_inquiry_without_a_second_one(self):
        self.client.post(self.url)
        inquiry = ContactRequest.objects.get()
        self.client.force_authenticate(self.seller)
        self.client.post(reverse('inquiry-replied', args=[inquiry.id]))
        self.client.force_authenticate(self.buyer)
        self.client.post(self.url, {'wants_video': True}, format='json')
        inquiry.refresh_from_db()
        self.assertEqual(ContactRequest.objects.count(), 1)
        self.assertTrue(inquiry.wants_video)
        self.assertIsNone(inquiry.replied_at)

    def test_listings_have_no_video_upload(self):
        self.client.force_authenticate(self.seller)
        response = self.client.post(f'/api/v1/posts/live-animals/{self.post.id}/video/')
        self.assertEqual(response.status_code, 404)
        self.assertNotIn('video', self.client.get(reverse('live-animal-detail', args=[self.post.id])).data)
