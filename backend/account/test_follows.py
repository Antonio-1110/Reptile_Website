from datetime import timedelta

from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from alerts.models import Alert
from post.models import EquipmentPost, LiveAnimalPost, Species, SpeciesRequest

from .models import Account, Block, Follow


class FollowSellerTests(APITestCase):
    def setUp(self):
        self.seller = Account.objects.create_user(username='follow_seller', email='fs@example.com', password='pass1234')
        self.buyer = Account.objects.create_user(username='follow_buyer', email='fb@example.com', password='pass1234')
        self.species = Species.objects.create(name='Follow Geckos')
        EquipmentPost.objects.create(account=self.seller, title='First', contact_info='{}')

    def list_animal(self, title='New gecko', **fields):
        with self.captureOnCommitCallbacks(execute=True):
            return LiveAnimalPost.objects.create(
                account=self.seller, species=self.species, title=title, contact_info='{}', **fields,
            )

    def test_following_shows_on_the_profile_and_in_the_following_list(self):
        self.client.force_authenticate(self.buyer)
        response = self.client.post(reverse('seller-follow', args=[self.seller.pk]))
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data, {'following': True, 'follower_count': 1})
        self.client.post(reverse('seller-follow', args=[self.seller.pk]))  # twice is harmless
        profile = self.client.get(reverse('seller-profile', args=[self.seller.pk])).data
        self.assertEqual((profile['follower_count'], profile['is_following']), (1, True))
        following = self.client.get(reverse('account-following')).data
        self.assertEqual([row['username'] for row in following], ['follow_seller'])

        self.client.delete(reverse('seller-follow', args=[self.seller.pk]))
        self.assertFalse(Follow.objects.exists())

    def test_you_cannot_follow_yourself_a_blocker_or_a_non_seller(self):
        self.client.force_authenticate(self.seller)
        self.assertEqual(self.client.post(reverse('seller-follow', args=[self.seller.pk])).status_code, 400)
        Block.objects.create(blocker=self.seller, blocked=self.buyer)
        self.client.force_authenticate(self.buyer)
        self.assertEqual(self.client.post(reverse('seller-follow', args=[self.seller.pk])).status_code, 403)
        self.client.force_authenticate(self.seller)
        self.assertEqual(self.client.post(reverse('seller-follow', args=[self.buyer.pk])).status_code, 404)

    def test_followers_get_one_alert_for_a_burst_of_new_listings(self):
        Follow.objects.create(follower=self.buyer, seller=self.seller)
        self.list_animal('Gecko one')
        self.list_animal('Gecko two')
        alerts = Alert.objects.filter(account=self.buyer)
        self.assertEqual(alerts.count(), 1)
        self.assertIn('/posts/', alerts.get().link)

        Follow.objects.update(alerted_at=timezone.now() - timedelta(hours=13))
        self.list_animal('Gecko three')
        self.assertEqual(alerts.count(), 2)

    def test_hidden_and_unreviewed_listings_alert_nobody(self):
        Follow.objects.create(follower=self.buyer, seller=self.seller)
        self.list_animal('Hidden', is_hidden=True)
        with self.captureOnCommitCallbacks(execute=True):
            LiveAnimalPost.objects.create(
                account=self.seller, species=None, species_request=SpeciesRequest.objects.create(name='Odd gecko'),
                title='Pending', contact_info='{}',
            )
        self.assertFalse(Alert.objects.filter(account=self.buyer).exists())
