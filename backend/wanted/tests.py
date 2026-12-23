from django.test import override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from account.models import Account, Block
from alerts.models import Alert
from post.models import LiveAnimalPost, Species

from .models import WantedAd


class WantedAdTests(APITestCase):
    def setUp(self):
        self.buyer = Account.objects.create_user(username='w_buyer', email='wb@example.com', password='pass1234')
        self.seller = Account.objects.create_user(username='w_seller', email='ws@example.com', password='pass1234')
        self.species = Species.objects.create(name='Wanted Pythons')

    def post_ad(self, **fields):
        self.client.force_authenticate(self.buyer)
        data = {'title': 'Looking for a clown ball python', 'species': self.species.pk, 'budget_max': '5000', 'location': 'TPE', **fields}
        return self.client.post(reverse('wanted-list'), data, format='json')

    def test_a_buyer_posts_an_ad_that_anyone_can_read_without_contact_details(self):
        self.assertEqual(self.post_ad().status_code, 201)
        self.client.force_authenticate(None)
        response = self.client.get(reverse('wanted-list'), {'species': self.species.pk})
        self.assertEqual(response.status_code, 200)
        ad = response.data['results'][0] if isinstance(response.data, dict) else response.data[0]
        self.assertEqual((ad['buyer'], ad['species_name']), ('w_buyer', 'Wanted Pythons'))
        self.assertNotIn('email', str(response.data))

    @override_settings(WANTED_MAX_OPEN=1)
    def test_a_buyer_has_a_limited_number_of_open_ads(self):
        self.post_ad()
        response = self.post_ad(title='Another')
        self.assertEqual(response.status_code, 400)

    def test_only_the_owner_edits_or_closes_an_ad(self):
        ad_id = self.post_ad().data['id']
        self.client.force_authenticate(self.seller)
        self.assertEqual(self.client.patch(reverse('wanted-detail', args=[ad_id]), {'status': 'closed'}, format='json').status_code, 403)
        self.client.force_authenticate(self.buyer)
        self.assertEqual(self.client.patch(reverse('wanted-detail', args=[ad_id]), {'status': 'closed'}, format='json').status_code, 200)
        self.client.force_authenticate(None)
        listed = self.client.get(reverse('wanted-list')).data
        self.assertEqual(len(listed['results'] if isinstance(listed, dict) else listed), 0)

    def test_a_seller_replies_once_with_a_listing_and_the_buyer_is_alerted(self):
        ad_id = self.post_ad().data['id']
        listing = LiveAnimalPost.objects.create(account=self.seller, species=self.species, title='Clown', contact_info='{}')
        self.client.force_authenticate(self.seller)
        url = reverse('wanted-replies', args=[ad_id])
        with self.captureOnCommitCallbacks(execute=True):
            response = self.client.post(url, {'message': 'I have one', 'listing_type': 'live_animal', 'listing_id': listing.pk}, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['listing']['path'], f'/posts/{listing.pk}')
        self.assertEqual(Alert.objects.filter(account=self.buyer, link=f'/wanted/{ad_id}').count(), 1)
        self.assertEqual(self.client.post(url, {'message': 'Again'}, format='json').status_code, 400)
        # Only the buyer reads replies.
        self.assertEqual(self.client.get(url).status_code, 403)
        self.client.force_authenticate(self.buyer)
        self.assertEqual([r['seller'] for r in self.client.get(url).data], ['w_seller'])

    def test_a_reply_can_only_point_at_the_sellers_own_listing(self):
        ad_id = self.post_ad().data['id']
        theirs = LiveAnimalPost.objects.create(account=self.buyer, species=self.species, title='Not yours', contact_info='{}')
        self.client.force_authenticate(self.seller)
        response = self.client.post(reverse('wanted-replies', args=[ad_id]), {'message': 'x', 'listing_type': 'live_animal', 'listing_id': theirs.pk}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_no_replies_to_your_own_closed_or_blocked_ads(self):
        ad_id = self.post_ad().data['id']
        url = reverse('wanted-replies', args=[ad_id])
        self.assertEqual(self.client.post(url, {'message': 'me'}, format='json').status_code, 400)
        Block.objects.create(blocker=self.buyer, blocked=self.seller)
        self.client.force_authenticate(self.seller)
        self.assertEqual(self.client.post(url, {'message': 'hi'}, format='json').status_code, 403)
        Block.objects.all().delete()
        WantedAd.objects.update(status='closed')
        self.assertEqual(self.client.post(url, {'message': 'hi'}, format='json').status_code, 400)

    def test_an_ad_untouched_for_two_months_leaves_the_list_until_edited(self):
        from datetime import timedelta
        from django.utils import timezone
        ad_id = self.post_ad().data['id']
        WantedAd.objects.filter(pk=ad_id).update(updated_at=timezone.now() - timedelta(days=61))
        listed = self.client.get(reverse('wanted-list')).data
        self.assertEqual(len(listed['results'] if isinstance(listed, dict) else listed), 0)
        self.client.patch(reverse('wanted-detail', args=[ad_id]), {'status': 'open'}, format='json')
        listed = self.client.get(reverse('wanted-list')).data
        self.assertEqual(len(listed['results'] if isinstance(listed, dict) else listed), 1)
