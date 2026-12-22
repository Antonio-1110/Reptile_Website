from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account, Block
from alerts.models import Alert
from post.models import LiveAnimalPost, Report, Species, SpeciesRequest

from . import totp
from .models import SiteBanner, StaffAction, StaffTwoFactor
from .permissions import issue_session


def make_account(username, **fields):
    return Account.objects.create_user(username=username, email=f'{username}@example.com', password='pass12345', **fields)


class StaffFixtures(APITestCase):
    def setUp(self):
        self.staff = make_account('moderator', is_staff=True)
        self.seller = make_account('seller')
        self.buyer = make_account('buyer')
        self.species = Species.objects.create(name='Test Pythons')
        self.listing = LiveAnimalPost.objects.create(account=self.seller, species=self.species, title='Pied male', contact_info='{}')

    def as_staff(self):
        self.client.force_authenticate(self.staff)
        self.client.credentials(HTTP_X_STAFF_SESSION=issue_session(self.staff))


class TwoStepSignInTests(StaffFixtures):
    def test_setup_then_a_valid_code_gives_a_staff_session(self):
        self.client.force_authenticate(self.staff)
        self.assertFalse(self.client.get(reverse('staff-2fa')).data['set_up'])
        secret = self.client.post(reverse('staff-2fa-setup')).data['secret']
        response = self.client.post(reverse('staff-2fa-verify'), {'code': totp.code_at(secret, totp.current_step())})
        self.assertEqual(response.status_code, 200)
        self.client.credentials(HTTP_X_STAFF_SESSION=response.data['session'])
        self.assertEqual(self.client.get(reverse('staff-dashboard')).status_code, 200)
        self.assertTrue(StaffAction.objects.filter(action='staff.2fa_setup').exists())

    def test_a_wrong_or_reused_code_is_refused(self):
        self.client.force_authenticate(self.staff)
        secret = self.client.post(reverse('staff-2fa-setup')).data['secret']
        code = totp.code_at(secret, totp.current_step())
        self.assertEqual(self.client.post(reverse('staff-2fa-verify'), {'code': '000000' if code != '000000' else '111111'}).status_code, 400)
        self.assertEqual(self.client.post(reverse('staff-2fa-verify'), {'code': code}).status_code, 200)
        self.assertEqual(self.client.post(reverse('staff-2fa-verify'), {'code': code}).status_code, 400)

    def test_a_session_issued_to_another_staff_member_does_not_work(self):
        other = make_account('other-staff', is_staff=True)
        self.client.force_authenticate(self.staff)
        self.client.credentials(HTTP_X_STAFF_SESSION=issue_session(other))
        self.assertEqual(self.client.get(reverse('staff-dashboard')).status_code, 403)

    def test_codes_follow_rfc_6238(self):
        # RFC 6238 appendix B test vector (SHA-1, T=59s), truncated to six digits.
        secret = 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
        self.assertEqual(totp.code_at(secret, 59 // 30), '287082')


class ModerationTests(StaffFixtures):
    def test_reports_are_grouped_per_listing_with_their_reasons(self):
        Report.objects.create(reporter=self.buyer, live_animal_post=self.listing, reason='scam', details='Asked for a deposit')
        self.as_staff()
        rows = self.client.get(reverse('staff-reports')).data
        self.assertEqual(rows[0]['listing']['id'], self.listing.id)
        self.assertEqual(rows[0]['reports'][0]['reason'], 'scam')

    def test_hide_and_warn_hides_the_listing_closes_reports_and_tells_the_seller(self):
        Report.objects.create(reporter=self.buyer, live_animal_post=self.listing)
        self.as_staff()
        url = reverse('staff-moderate-listing', kwargs={'kind': 'live_animal', 'pk': self.listing.pk})
        response = self.client.post(url, {'decision': 'hide_warn', 'reason': 'Protected species'})
        self.assertEqual(response.status_code, 200)
        self.listing.refresh_from_db()
        self.assertTrue(self.listing.is_hidden)
        self.assertEqual(Report.objects.get().status, Report.Status.RESOLVED)
        self.assertTrue(Alert.objects.filter(account=self.seller).exists())
        self.assertEqual(StaffAction.objects.get(action='listing.hide_warn').reason, 'Protected species')

    def test_dismissing_unhides_a_listing_reports_had_hidden(self):
        self.listing.is_hidden = True
        self.listing.save()
        Report.objects.create(reporter=self.buyer, live_animal_post=self.listing)
        self.as_staff()
        self.client.post(reverse('staff-moderate-listing', kwargs={'kind': 'live_animal', 'pk': self.listing.pk}), {'decision': 'dismiss'})
        self.listing.refresh_from_db()
        self.assertFalse(self.listing.is_hidden)


class AccountActionTests(StaffFixtures):
    def test_a_suspended_account_cannot_sign_in_and_its_listings_disappear(self):
        self.as_staff()
        response = self.client.post(reverse('staff-account-action', kwargs={'pk': self.seller.pk, 'action': 'suspend'}), {'reason': 'Scam reports'})
        self.assertEqual(response.status_code, 200)
        self.client.credentials()
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(reverse('live-animal-list')).data['count'], LiveAnimalPost.objects.filter(LiveAnimalPost.PUBLISHED).count())
        self.assertFalse(LiveAnimalPost.objects.filter(LiveAnimalPost.PUBLISHED, pk=self.listing.pk).exists())
        login = self.client.post(reverse('jwt-login'), {'username': 'seller', 'password': 'pass12345'})
        self.assertNotEqual(login.status_code, 200)

    def test_a_suspension_needs_a_reason_and_never_hits_staff(self):
        self.as_staff()
        url = reverse('staff-account-action', kwargs={'pk': self.seller.pk, 'action': 'suspend'})
        self.assertEqual(self.client.post(url, {'reason': ''}).status_code, 400)
        url = reverse('staff-account-action', kwargs={'pk': make_account('x', is_staff=True).pk, 'action': 'suspend'})
        self.assertEqual(self.client.post(url, {'reason': 'no'}).status_code, 400)

    def test_staff_can_grant_a_plan_and_it_is_logged(self):
        self.as_staff()
        self.client.post(reverse('staff-account-action', kwargs={'pk': self.seller.pk, 'action': 'plan'}), {'plan': 'pro'})
        self.seller.refresh_from_db()
        self.assertEqual(self.seller.plan, 'pro')
        self.assertTrue(StaffAction.objects.filter(action='account.plan', target_id=self.seller.pk).exists())

    def test_account_search_finds_by_email(self):
        self.as_staff()
        rows = self.client.get(reverse('staff-accounts'), {'q': 'seller@example'}).data
        self.assertEqual([row['username'] for row in rows], ['seller'])


class SpeciesAndBannerTests(StaffFixtures):
    def test_a_requested_species_can_be_added_as_new(self):
        request = SpeciesRequest.objects.create(name='Sunbeam Snakes')
        LiveAnimalPost.objects.create(account=self.seller, species_request=request, title='Sunbeam', contact_info='{}')
        self.as_staff()
        response = self.client.post(reverse('staff-species-request', kwargs={'pk': request.pk}), {'decision': 'new'})
        self.assertEqual(response.data['listings'], 1)
        self.assertTrue(Species.objects.filter(name='Sunbeam Snakes').exists())

    def test_the_banner_needs_both_languages_and_shows_publicly_until_it_ends(self):
        self.as_staff()
        url = reverse('staff-banner')
        self.assertEqual(self.client.put(url, {'message_en': 'Maintenance tonight', 'message_zh': '', 'active': True}).status_code, 400)
        self.assertEqual(self.client.put(url, {'message_en': 'Maintenance tonight', 'message_zh': '今晚維護', 'active': True}).status_code, 200)
        self.client.credentials()
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(reverse('site-banner')).data['message_zh'], '今晚維護')
        SiteBanner.objects.update(ends_at=timezone.now())
        self.assertFalse(self.client.get(reverse('site-banner')).data['active'])

    def test_switches_can_be_flipped_and_are_logged(self):
        self.as_staff()
        response = self.client.put(reverse('staff-switches'), {'name': 'auctions', 'enabled': True}, format='json')
        self.assertTrue(next(item for item in response.data if item['name'] == 'auctions')['enabled'])
        self.assertTrue(StaffAction.objects.filter(action='switch.set').exists())


class BlockAndReportAccountTests(StaffFixtures):
    def test_a_blocked_buyer_cannot_contact_the_seller_and_the_seller_no_longer_sees_their_listings(self):
        self.client.force_authenticate(self.seller)
        self.client.post(reverse('account-blocks'), {'blocked': self.buyer.pk})
        self.assertTrue(Block.objects.filter(blocker=self.seller, blocked=self.buyer).exists())
        LiveAnimalPost.objects.create(account=self.buyer, species=self.species, title='Buyer listing', contact_info='{}')
        titles = [item['title'] for item in self.client.get(reverse('live-animal-list')).data['results']]
        self.assertNotIn('Buyer listing', titles)
        self.client.force_authenticate(self.buyer)
        response = self.client.post(reverse('live-animal-contact', kwargs={'pk': self.listing.pk}))
        self.assertEqual(response.status_code, 403)

    def test_blocks_can_be_listed_and_removed(self):
        self.client.force_authenticate(self.seller)
        block = self.client.post(reverse('account-blocks'), {'blocked': self.buyer.pk}).data
        self.assertEqual([item['username'] for item in self.client.get(reverse('account-blocks')).data], ['buyer'])
        self.assertEqual(self.client.delete(reverse('account-block', kwargs={'pk': block['id']})).status_code, 204)
        self.assertFalse(Block.objects.exists())

    def test_an_account_can_be_reported_with_a_reason(self):
        self.client.force_authenticate(self.buyer)
        response = self.client.post(reverse('seller-report', kwargs={'pk': self.seller.pk}), {'reason': 'abuse', 'details': 'Rude'})
        self.assertEqual(response.status_code, 200)
        report = Report.objects.get(reported_account=self.seller)
        self.assertEqual((report.reason, report.details), ('abuse', 'Rude'))
        self.assertEqual(self.client.post(reverse('seller-report', kwargs={'pk': self.seller.pk}), {'reason': 'nope'}).status_code, 400)

    def test_a_listing_report_keeps_its_reason(self):
        self.client.force_authenticate(self.buyer)
        self.client.post(reverse('live-animal-report', kwargs={'pk': self.listing.pk}), {'reason': 'protected_species'})
        self.assertEqual(Report.objects.get().reason, 'protected_species')


class PublicExpoTests(APITestCase):
    def test_upcoming_published_expos_are_listed_soonest_first(self):
        from datetime import timedelta
        from django.utils import timezone
        from .models import Expo
        today = timezone.localdate()
        Expo.objects.create(name_en='Later', starts_on=today + timedelta(days=30))
        Expo.objects.create(name_en='Running', name_zh='進行中', starts_on=today - timedelta(days=1), ends_on=today + timedelta(days=1))
        Expo.objects.create(name_en='Over', starts_on=today - timedelta(days=5))
        Expo.objects.create(name_en='Draft', starts_on=today + timedelta(days=3), is_published=False)
        response = self.client.get(reverse('site-expos'))
        self.assertEqual([e['name_en'] for e in response.data], ['Running', 'Later'])
        self.assertEqual(response.data[1]['name_zh'], 'Later')  # falls back to English
