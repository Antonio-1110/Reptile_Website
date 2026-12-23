from datetime import timedelta

from django.core import mail
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account, Block

from . import weekly
from .models import EquipmentPost, LiveAnimalPost, Species


@override_settings(WEEKLY_DIGEST_LISTINGS=12, WEEKLY_DIGEST_MAX_PER_RUN=80)
class WeeklyDigestTests(APITestCase):
    def setUp(self):
        self.reader = Account.objects.create_user(username='wk_reader', email='reader@example.com', password='pass1234', weekly_digest=True)
        self.seller = Account.objects.create_user(
            username='wk_seller', email='seller@example.com', password='pass1234', phone_number='0912345678',
        )
        self.species = Species.objects.create(name='Weekly geckos')

    def animal(self, title, **fields):
        return LiveAnimalPost.objects.create(account=self.seller, species=self.species, title=title, contact_info='{}', price=1200, **fields)

    def test_opted_in_accounts_get_new_listings_without_contact_details_once_a_week(self):
        self.animal('Fresh gecko')
        EquipmentPost.objects.create(account=self.seller, title='Fresh tank', contact_info='{}')
        old = self.animal('Old gecko')
        LiveAnimalPost.objects.filter(pk=old.pk).update(created_at=timezone.now() - timedelta(days=9))
        self.animal('Hidden gecko', is_hidden=True)

        self.assertEqual(weekly.send_all(), 1)
        self.assertEqual(len(mail.outbox), 1)
        message = mail.outbox[0]
        self.assertEqual(message.to, ['reader@example.com'])
        self.assertIn('Fresh gecko', message.body)
        self.assertIn('Fresh tank', message.body)
        self.assertNotIn('Old gecko', message.body)
        self.assertNotIn('Hidden gecko', message.body)
        self.assertNotIn('0912345678', message.body)
        self.assertNotIn('seller@example.com', message.body)

        self.assertEqual(weekly.send_all(), 0)  # not again the same week
        self.assertEqual(weekly.send_all(now=timezone.now() + timedelta(days=7)), 0)  # nothing new since
        self.animal('Next week gecko')
        Account.objects.filter(pk=self.reader.pk).update(weekly_digest_sent_at=timezone.now() - timedelta(days=7))
        self.assertEqual(weekly.send_all(), 1)

    def test_nobody_is_mailed_without_opting_in_and_blocked_sellers_are_left_out(self):
        self.animal('Fresh gecko')
        Account.objects.filter(pk=self.reader.pk).update(weekly_digest=False)
        self.assertEqual(weekly.send_all(), 0)
        Account.objects.filter(pk=self.reader.pk).update(weekly_digest=True)
        Block.objects.create(blocker=self.reader, blocked=self.seller)
        self.assertEqual(weekly.send_all(), 0)
        self.assertEqual(mail.outbox, [])

    @override_settings(WEEKLY_DIGEST_MAX_PER_RUN=1)
    def test_one_run_sends_no_more_than_the_cap(self):
        Account.objects.create_user(username='wk_other', email='other@example.com', password='pass1234', weekly_digest=True)
        self.animal('Fresh gecko')
        self.assertEqual(weekly.send_all(), 1)
        self.assertEqual(weekly.send_all(), 1)
        self.assertEqual(weekly.send_all(), 0)

    def test_the_setting_is_on_the_users_own_profile(self):
        self.client.force_authenticate(self.seller)
        response = self.client.patch(reverse('profile'), {'weekly_digest': True}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data['weekly_digest'])
        self.assertTrue(Account.objects.get(pk=self.seller.pk).weekly_digest)
