"""
Small gaps closed after the big feature merge: reporting wanted ads, followers hearing about listings
that went live after review, a note on inquiries, and expiry in the market history.
"""
from datetime import timedelta

from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account, Follow
from alerts.models import Alert
from market.models import ListingEvent
from staff.permissions import issue_session
from wanted.models import WantedAd

from . import expiry, protected
from . import species as species_review
from .models import ContactRequest, LiveAnimalPost, Report, Species, SpeciesRequest


def make_account(username, **fields):
    return Account.objects.create_user(username=username, email=f'{username}@example.com', password='pass1234', **fields)


@override_settings(REPORT_AUTO_HIDE_THRESHOLD=2)
class WantedAdReportTests(APITestCase):
    def setUp(self):
        self.buyer = make_account('le_buyer')
        self.ad = WantedAd.objects.create(account=self.buyer, title='Looking for a leopard gecko')
        self.url = reverse('wanted-report', args=[self.ad.pk])

    def report(self, account, **data):
        self.client.force_authenticate(account)
        return self.client.post(self.url, {'reason': 'scam', **data}, format='json')

    def test_a_signed_in_account_reports_an_ad_once_per_review(self):
        reporter = make_account('le_reporter')
        self.assertEqual(self.report(reporter, details='Asks for a deposit first').status_code, 200)
        self.report(reporter)
        report = Report.objects.get()
        self.assertEqual((report.wanted_ad, report.reason, report.details), (self.ad, 'scam', 'Asks for a deposit first'))

    def test_the_buyer_cannot_report_their_own_ad_and_strangers_must_sign_in(self):
        self.assertEqual(self.report(self.buyer).status_code, 400)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.post(self.url, {'reason': 'scam'}, format='json').status_code, 401)

    def test_an_unknown_reason_is_refused(self):
        self.assertEqual(self.report(make_account('le_odd'), reason='nope').status_code, 400)

    def test_enough_reporters_hide_the_ad_until_staff_dismiss_the_reports(self):
        self.report(make_account('le_one'))
        self.assertFalse(WantedAd.objects.get(pk=self.ad.pk).is_hidden)
        self.report(make_account('le_two'))
        self.assertTrue(WantedAd.objects.get(pk=self.ad.pk).is_hidden)
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(reverse('wanted-detail', args=[self.ad.pk])).status_code, 404)

        staff = make_account('le_staff', is_staff=True)
        self.client.force_authenticate(staff)
        self.client.credentials(HTTP_X_STAFF_SESSION=issue_session(staff))
        queue = self.client.get(reverse('staff-reports')).data
        self.assertEqual([(row['kind'], row['wanted']['id'], len(row['reports'])) for row in queue], [('wanted', self.ad.pk, 2)])
        response = self.client.post(reverse('staff-moderate-wanted', args=[self.ad.pk]), {'decision': 'dismiss'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertFalse(WantedAd.objects.get(pk=self.ad.pk).is_hidden)
        self.assertFalse(Report.objects.filter(status=Report.Status.PENDING).exists())

    def test_staff_hide_an_ad_and_the_choice_is_checked(self):
        self.report(make_account('le_three'))
        staff = make_account('le_staff2', is_staff=True)
        self.client.force_authenticate(staff)
        self.client.credentials(HTTP_X_STAFF_SESSION=issue_session(staff))
        url = reverse('staff-moderate-wanted', args=[self.ad.pk])
        self.assertEqual(self.client.post(url, {'decision': 'delete'}, format='json').status_code, 400)
        self.client.post(url, {'decision': 'hide'}, format='json')
        self.assertTrue(WantedAd.objects.get(pk=self.ad.pk).is_hidden)
        self.assertEqual(Report.objects.get().status, Report.Status.RESOLVED)


class FollowersAfterReviewTests(APITestCase):
    def setUp(self):
        self.seller = make_account('le_seller')
        self.follower = make_account('le_follower')
        self.staff = make_account('le_reviewer', is_staff=True)
        Follow.objects.create(follower=self.follower, seller=self.seller)

    def test_followers_hear_about_a_listing_once_its_species_is_approved(self):
        request = SpeciesRequest.objects.create(name='Odd gecko')
        with self.captureOnCommitCallbacks(execute=True):
            LiveAnimalPost.objects.create(account=self.seller, species=None, species_request=request, title='Odd one', contact_info='{}')
        self.assertFalse(Alert.objects.filter(account=self.follower).exists())
        with self.captureOnCommitCallbacks(execute=True):
            species_review.create_and_approve(request, self.staff)
        self.assertEqual(Alert.objects.filter(account=self.follower).count(), 1)

    def test_followers_hear_about_a_permit_listing_only_once_the_permit_is_accepted(self):
        species = Species.objects.create(name='Permit tortoise', trade_rule=Species.TradeRule.PERMIT)
        with self.captureOnCommitCallbacks(execute=True):
            post = LiveAnimalPost.objects.create(
                account=self.seller, species=species, title='Needs a permit', contact_info='{}',
                permit_number='ABC-1', permit_status=LiveAnimalPost.PermitStatus.PENDING,
            )
        self.assertFalse(Alert.objects.filter(account=self.follower).exists())
        with self.captureOnCommitCallbacks(execute=True):
            protected.decide_permit(post, approve=True)
        self.assertEqual(Alert.objects.filter(account=self.follower).count(), 1)


class InquiryMessageTests(APITestCase):
    def setUp(self):
        self.seller = make_account('le_shop')
        self.buyer = make_account('le_keeper')
        self.post = LiveAnimalPost.objects.create(
            account=self.seller, species=Species.objects.create(name='Note geckos'), title='Gecko', contact_info='{}',
        )
        self.url = reverse('live-animal-contact', args=[self.post.pk])
        self.client.force_authenticate(self.buyer)

    def test_the_buyer_adds_a_note_that_only_the_seller_reads(self):
        response = self.client.post(self.url, {'message': '  Is she eating frozen-thawed?  '}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(ContactRequest.objects.get().message, 'Is she eating frozen-thawed?')
        self.assertEqual(self.client.get(self.url).data['message'], 'Is she eating frozen-thawed?')
        self.client.force_authenticate(self.seller)
        inquiries = self.client.get(reverse('inquiry-list'), {'role': 'seller'}).data
        rows = inquiries['results'] if isinstance(inquiries, dict) else inquiries
        self.assertEqual(rows[0]['message'], 'Is she eating frozen-thawed?')
        self.client.force_authenticate(None)
        self.assertNotIn('frozen-thawed', str(self.client.get(reverse('live-animal-detail', args=[self.post.pk])).data))

    def test_a_note_with_contact_details_or_too_long_is_refused(self):
        response = self.client.post(self.url, {'message': 'Call me on 0912-345-678'}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('message', response.data)
        self.assertEqual(self.client.post(self.url, {'message': 'x' * 501}, format='json').status_code, 400)
        self.assertFalse(ContactRequest.objects.exists())

    def test_the_note_is_optional(self):
        self.assertEqual(self.client.post(self.url, {}, format='json').status_code, 200)
        self.assertEqual(ContactRequest.objects.get().message, '')


@override_settings(LISTING_EXPIRE_DAYS=60, LISTING_EXPIRY_GRACE_DAYS=14)
class ExpiryMarketEventTests(APITestCase):
    def test_an_expired_listing_leaves_an_event_in_the_market_history(self):
        seller = make_account('le_stale')
        post = LiveAnimalPost.objects.create(
            account=seller, species=Species.objects.create(name='Stale geckos'), title='Old gecko', contact_info='{}',
        )
        LiveAnimalPost.objects.filter(pk=post.pk).update(
            created_at=timezone.now() - timedelta(days=80), expiry_warned_at=timezone.now() - timedelta(days=15),
        )
        self.assertEqual(expiry.run(), (0, 1))
        self.assertTrue(ListingEvent.objects.filter(listing_id=post.pk, kind=ListingEvent.Kind.EXPIRED).exists())
        post.refresh_from_db()
        expiry.renew(post)
        self.assertTrue(ListingEvent.objects.filter(listing_id=post.pk, kind=ListingEvent.Kind.AVAILABLE).exists())
