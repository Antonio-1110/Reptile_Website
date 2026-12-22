from datetime import timedelta
from decimal import Decimal
import io
import shutil
import tempfile

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import Image
from rest_framework.test import APITestCase

from .models import Account, UsernameChange


class AccountTypeBehaviorTests(TestCase):
    def test_hobbyist_has_no_rating_requirements(self):
        account = Account.objects.create_user(
            username='hobbyist',
            email='hobbyist@example.com',
            password='pass1234',
            account_type=Account.AccountType.HOBBYIST,
        )

        self.assertFalse(account.is_commercial)
        self.assertFalse(account.requires_rating)
        self.assertTrue(account.can_upload_images(3))
        self.assertTrue(account.can_create_post())

    def test_commercial_accounts_require_rating_and_more_limits(self):
        account = Account.objects.create_user(
            username='dealer',
            email='dealer@example.com',
            password='pass1234',
            account_type=Account.AccountType.COMMERCIAL,
            seller_rating=4.8,
            total_reviews=20,
            is_paid_account=True,
        )

        self.assertTrue(account.is_commercial)
        self.assertTrue(account.requires_rating)
        self.assertTrue(account.can_upload_images(10))
        self.assertTrue(account.can_create_post())


class ProfileQuotaTests(APITestCase):
    def test_profile_includes_post_usage_and_remaining_quota(self):
        account = Account.objects.create_user(
            username='profile-seller',
            email='profile@example.com',
            password='pass1234',
        )
        self.client.force_authenticate(account)

        response = self.client.get(reverse('profile'))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['post_count'], 0)
        self.assertEqual(response.data['remaining_post_count'], 5)


class ProfileUpdateTests(APITestCase):
    def setUp(self):
        self.account = Account.objects.create_user(
            username='settings-user',
            email='settings@example.com',
            password='pass1234',
        )
        self.client.force_authenticate(self.account)

    def test_user_can_update_editable_profile_fields(self):
        response = self.client.patch(reverse('profile'), {
            'first_name': 'Gecko Garden',
            'last_name': '',
            'phone_number': '0912-345-678',
            'line_id': 'geckogarden',
            'contact_email': 'hello@geckogarden.tw',
            'instagram': '@geckogarden',
            'facebook': 'https://facebook.com/geckogarden',
            'bio': 'Leopard gecko breeder in Tainan.',
        }, format='json')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['display_name'], 'Gecko Garden')
        self.assertEqual(response.data['phone_number'], '0912-345-678')
        self.assertEqual(response.data['line_id'], 'geckogarden')
        self.assertEqual(response.data['contact_email'], 'hello@geckogarden.tw')
        self.assertEqual(response.data['instagram'], '@geckogarden')
        self.assertEqual(response.data['facebook'], 'https://facebook.com/geckogarden')
        self.account.refresh_from_db()
        self.assertEqual(self.account.bio, 'Leopard gecko breeder in Tainan.')

    def test_account_type_paid_status_verification_and_rating_are_read_only(self):
        self.client.patch(reverse('profile'), {
            'account_type': 'commercial',
            'is_paid_account': True,
            'verified_seller': True,
            'seller_rating': 5.0,
        }, format='json')

        self.account.refresh_from_db()
        self.assertFalse(self.account.is_commercial)
        self.assertFalse(self.account.is_paid_account)
        self.assertFalse(self.account.verified_seller)
        self.assertEqual(self.account.seller_rating, 0.0)

    def test_username_must_stay_unique(self):
        Account.objects.create_user(username='taken', email='taken@example.com', password='pass1234')

        response = self.client.patch(reverse('profile'), {'username': 'taken'}, format='json')

        self.assertEqual(response.status_code, 400)
        self.assertIn('username', response.data)

    def test_contact_email_must_be_valid(self):
        response = self.client.patch(reverse('profile'), {'contact_email': 'not-an-email'}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('contact_email', response.data)

    def test_bio_length_is_limited(self):
        response = self.client.patch(reverse('profile'), {'bio': 'x' * 501}, format='json')
        self.assertEqual(response.status_code, 400)

    def test_profile_requires_authentication(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(reverse('profile')).status_code, 401)

    def test_private_contact_fields_stay_out_of_public_listings(self):
        from post.models import LiveAnimalPost, Species

        self.account.phone_number = '0912-345-678'
        self.account.line_id = 'geckogarden'
        self.account.contact_email = 'hello@geckogarden.tw'
        self.account.instagram = '@geckogarden'
        self.account.facebook = 'geckogarden'
        self.account.save()
        LiveAnimalPost.objects.create(
            account=self.account, species=Species.objects.create(name='Leopard Geckos'),
            title='Gecko', description='d', contact_info='{}',
        )
        self.client.force_authenticate(None)

        seller = self.client.get(reverse('live-animal-list')).data['results'][0]['seller']

        for field in ('phone_number', 'line_id', 'email', 'contact_email', 'instagram', 'facebook', 'first_name', 'last_name'):
            self.assertNotIn(field, seller)


@override_settings(USERNAME_CHANGE_DAYS=30)
class UsernameChangeTests(APITestCase):
    def setUp(self):
        self.account = Account.objects.create_user(username='gecko_shop', email='shop@example.com', password='pass1234')
        Account.objects.filter(pk=self.account.pk).update(date_joined=timezone.now() - timedelta(days=90))
        self.account.refresh_from_db()
        self.client.force_authenticate(self.account)

    def rename(self, username, account=None):
        if account:
            self.client.force_authenticate(account)
        return self.client.patch(reverse('profile'), {'username': username}, format='json')

    def test_a_username_can_change_and_the_old_one_is_recorded(self):
        response = self.rename('gecko_garden')

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['username'], 'gecko_garden')
        change = UsernameChange.objects.get(account=self.account)
        self.assertEqual((change.old_username, change.new_username), ('gecko_shop', 'gecko_garden'))

    def test_it_cannot_change_again_until_the_wait_is_over(self):
        self.rename('gecko_garden')

        response = self.rename('gecko_world')

        self.assertEqual(response.status_code, 400)
        self.assertIn('username', response.data)
        profile = self.client.get(reverse('profile')).data
        self.assertEqual(profile['username'], 'gecko_garden')
        self.assertEqual(profile['username_change_days'], 30)
        self.assertIsNotNone(profile['username_change_available_at'])

    def test_it_can_change_again_after_the_wait(self):
        self.rename('gecko_garden')
        UsernameChange.objects.update(changed_at=timezone.now() - timedelta(days=31))

        self.assertIsNone(self.client.get(reverse('profile')).data['username_change_available_at'])
        self.assertEqual(self.rename('gecko_world').status_code, 200)

    def test_saving_other_fields_with_the_same_username_is_always_allowed(self):
        self.rename('gecko_garden')

        response = self.client.patch(reverse('profile'), {'username': 'gecko_garden', 'bio': 'Hi'}, format='json')

        self.assertEqual(response.status_code, 200)

    def test_nobody_else_can_take_a_name_just_given_up(self):
        self.rename('gecko_garden')
        other = Account.objects.create_user(username='copycat', email='copycat@example.com', password='pass1234')

        response = self.rename('Gecko_Shop', account=other)

        self.assertEqual(response.status_code, 400)
        self.assertIn('username', response.data)

    def test_a_given_up_name_frees_up_after_the_wait(self):
        self.rename('gecko_garden')
        UsernameChange.objects.update(changed_at=timezone.now() - timedelta(days=31))
        other = Account.objects.create_user(username='newcomer', email='newcomer@example.com', password='pass1234')

        self.assertEqual(self.rename('gecko_shop', account=other).status_code, 200)

    def test_names_differing_only_in_case_are_taken(self):
        Account.objects.create_user(username='apex_exotics', email='apex@example.com', password='pass1234')

        self.assertEqual(self.rename('Apex_Exotics').status_code, 400)
        response = self.client.post(reverse('jwt-register'), {
            'username': 'APEX_EXOTICS', 'email': 'fake@example.com', 'password': 'S3curePass!23',
        })
        self.assertEqual(response.status_code, 400)

    def test_changes_on_the_first_day_are_free_and_not_recorded(self):
        # e.g. the choose-username step right after Google sign-in, whose first name came from the email address
        new = Account.objects.create_user(username='mei.lin.1990', email='mei@example.com', password='pass1234')

        self.assertEqual(self.rename('gecko_mei', account=new).status_code, 200)
        self.assertEqual(self.rename('gecko_mei2', account=new).status_code, 200)
        self.assertFalse(UsernameChange.objects.filter(account=new).exists())

    @override_settings(USERNAME_CHANGE_DAYS=0)
    def test_zero_days_turns_the_wait_off(self):
        self.rename('gecko_garden')

        self.assertEqual(self.rename('gecko_world').status_code, 200)
        self.assertEqual(self.rename('gecko_shop', account=Account.objects.create_user(username='x1', email='x1@example.com')).status_code, 200)


class RegistrationTests(APITestCase):
    def test_registration_cannot_self_assign_commercial_type_or_rating(self):
        response = self.client.post(reverse('jwt-register'), {
            'username': 'sneaky',
            'email': 'sneaky@example.com',
            'password': 'S3curePass!23',
            'account_type': 'commercial',
            'is_paid_account': True,
            'verified_seller': True,
            'seller_rating': 5.0,
        }, format='json')

        self.assertEqual(response.status_code, 201)
        account = Account.objects.get(username='sneaky')
        self.assertFalse(account.is_commercial)
        self.assertFalse(account.is_paid_account)
        self.assertFalse(account.verified_seller)
        self.assertEqual(account.seller_rating, 0.0)


class AccountPlansTests(APITestCase):
    def test_plans_are_public_and_match_account_limits(self):
        response = self.client.get(reverse('account-plans'))

        self.assertEqual(response.status_code, 200)
        plans = {plan['id']: plan for plan in response.data}
        self.assertEqual(plans['hobbyist']['max_post_count'], Account(account_type='hobbyist').max_post_count)
        self.assertEqual(
            plans['commercial_paid']['max_images_per_post'],
            Account(account_type='commercial', is_paid_account=True).max_images_per_post,
        )
        self.assertFalse(plans['hobbyist']['can_start_auction'])
        self.assertTrue(plans['commercial']['can_start_auction'])
        self.assertTrue(plans['commercial_paid']['can_start_auction'])

    @override_settings(
        AUCTION_FEE_RATE_COMMERCIAL=Decimal('0.05'), AUCTION_FEE_RATE_PRO=Decimal('0.03'),
        PLAN_PRICE_COMMERCIAL=Decimal('299'), PLAN_PRICE_PRO=Decimal('499'),
    )
    def test_plans_show_their_monthly_price_and_auction_fee(self):
        plans = {plan['id']: plan for plan in self.client.get(reverse('account-plans')).data}
        self.assertEqual((plans['commercial']['monthly_price'], plans['commercial']['auction_fee_rate']), ('299', '0.05'))
        self.assertEqual((plans['commercial_paid']['monthly_price'], plans['commercial_paid']['auction_fee_rate']), ('499', '0.03'))
        self.assertIsNone(plans['hobbyist']['monthly_price'])
        self.assertIsNone(plans['hobbyist']['auction_fee_rate'])



class SellerProfileTests(APITestCase):
    def setUp(self):
        from post.models import EquipmentPost, LiveAnimalPost, Species

        self.seller = Account.objects.create_user(
            username='gecko_shop', email='shop@example.com', password='pass1234', first_name='Mei', last_name='Lin',
            phone_number='0911222333', line_id='shopline', bio='Crested geckos since 2015.', verified_seller=True,
        )
        self.buyer = Account.objects.create_user(username='just_buying', email='buyer@example.com', password='pass1234')
        species = Species.objects.create(name='Profile Geckos')
        LiveAnimalPost.objects.all().delete()  # ignore the sample listings from migration 0006
        self.gecko = LiveAnimalPost.objects.create(account=self.seller, species=species, title='Gecko', description='d', contact_info='{}')
        self.other = LiveAnimalPost.objects.create(account=self.buyer, species=species, title='Not theirs', description='d', contact_info='{}')
        LiveAnimalPost.objects.filter(pk=self.other.pk).delete()
        EquipmentPost.objects.create(account=self.seller, title='Tank', description='d', contact_info='')

    def test_seller_profile_is_public_and_has_no_contact_details(self):
        response = self.client.get(reverse('seller-profile', args=[self.seller.id]))

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['display_name'], 'Mei Lin')
        self.assertEqual(response.data['bio'], 'Crested geckos since 2015.')
        self.assertTrue(response.data['verified_seller'])
        self.assertEqual((response.data['live_animal_count'], response.data['equipment_count']), (1, 1))
        for private in ('email', 'phone_number', 'line_id', 'contact_email', 'personal_id', 'instagram', 'facebook'):
            self.assertNotIn(private, response.data)
        self.assertNotIn('0911222333', str(response.data))

    def test_accounts_without_listings_have_no_public_profile(self):
        self.assertEqual(self.client.get(reverse('seller-profile', args=[self.buyer.id])).status_code, 404)

    def test_deactivated_sellers_have_no_public_profile(self):
        Account.objects.filter(pk=self.seller.pk).update(is_active=False)
        self.assertEqual(self.client.get(reverse('seller-profile', args=[self.seller.id])).status_code, 404)

    def test_listings_can_be_filtered_to_one_seller(self):
        live = self.client.get(reverse('live-animal-list'), {'seller': self.seller.id}).data
        self.assertEqual([item['title'] for item in live['results']], ['Gecko'])
        equipment = self.client.get(reverse('equipment-list'), {'seller': self.seller.id}).data
        self.assertEqual([item['title'] for item in equipment['results']], ['Tank'])
        self.assertEqual(self.client.get(reverse('equipment-list'), {'seller': self.buyer.id}).data['count'], 0)


class SellerReviewTests(APITestCase):
    def setUp(self):
        from post.models import LiveAnimalPost, Species

        self.seller = Account.objects.create_user(username='gecko_shop', email='shop@example.com', password='pass1234')
        self.buyer = Account.objects.create_user(
            username='happy_buyer', email='buyer@example.com', password='pass1234', first_name='Private', last_name='Person',
        )
        self.other = Account.objects.create_user(username='second_buyer', email='other@example.com', password='pass1234')
        self.stranger = Account.objects.create_user(username='stranger', email='stranger@example.com', password='pass1234')
        LiveAnimalPost.objects.all().delete()  # ignore the sample listings from migration 0006
        self.listing = LiveAnimalPost.objects.create(
            account=self.seller, species=Species.objects.create(name='Review Geckos'), title='Gecko', description='d', contact_info='{}',
        )
        self.url = reverse('seller-reviews', args=[self.seller.id])

    def contacted(self, user):
        from post.models import ContactRequest
        ContactRequest.objects.create(requester=user, live_animal_post=self.listing)

    def review(self, user, rating, comment=''):
        self.client.force_authenticate(user)
        return self.client.post(self.url, {'rating': rating, 'comment': comment}, format='json')

    def rating(self):
        self.seller.refresh_from_db()
        return self.seller.seller_rating, self.seller.total_reviews

    def test_only_buyers_who_contacted_the_seller_can_review(self):
        response = self.review(self.stranger, 5)
        self.assertEqual(response.status_code, 403)
        self.assertIn('contacting', response.data['detail'])
        self.contacted(self.buyer)
        self.assertEqual(self.review(self.buyer, 5).status_code, 201)

    def test_sellers_cannot_review_themselves(self):
        self.assertEqual(self.review(self.seller, 5).status_code, 403)

    def test_rating_is_recomputed_on_every_change(self):
        self.contacted(self.buyer)
        self.contacted(self.other)
        self.review(self.buyer, 5, 'Healthy gecko, great packing.')
        self.assertEqual(self.rating(), (5.0, 1))
        self.review(self.other, 2)
        self.assertEqual(self.rating(), (3.5, 2))

        response = self.review(self.buyer, 4, 'Updated')  # a second POST edits the same review
        self.assertEqual(response.status_code, 200)
        self.assertEqual(self.rating(), (3.0, 2))

        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.delete(self.url).status_code, 204)
        self.assertEqual(self.rating(), (4.0, 1))
        self.assertEqual(self.client.delete(self.url).status_code, 404)

    def test_rating_must_be_one_to_five(self):
        self.contacted(self.buyer)
        self.assertEqual(self.review(self.buyer, 0).status_code, 400)
        self.assertEqual(self.review(self.buyer, 6).status_code, 400)
        self.assertEqual(self.rating(), (0.0, 0))

    def test_reviews_are_public_and_show_only_the_reviewers_username(self):
        self.contacted(self.buyer)
        self.review(self.buyer, 5, 'Great')
        self.client.force_authenticate(None)
        results = self.client.get(self.url).data['results']
        self.assertEqual(results[0]['reviewer'], 'happy_buyer')
        self.assertNotIn('Private', str(results))
        self.assertFalse(results[0]['is_mine'])

    def test_profile_tells_the_viewer_whether_they_can_review(self):
        profile_url = reverse('seller-profile', args=[self.seller.id])
        self.assertFalse(self.client.get(profile_url).data['can_review'])  # anonymous
        self.contacted(self.buyer)
        self.client.force_authenticate(self.buyer)
        self.assertTrue(self.client.get(profile_url).data['can_review'])
        self.review(self.buyer, 4, 'Nice')
        self.assertEqual(self.client.get(profile_url).data['my_review']['rating'], 4)

    def test_auction_buyers_with_a_completed_order_can_review(self):
        from datetime import timedelta
        from decimal import Decimal
        from django.utils import timezone
        from auction.models import Auction, Order

        auction = Auction.objects.create(
            seller=self.seller, live_animal_post=self.listing, starting_price=Decimal('100'), min_increment=Decimal('10'),
            deposit_amount=Decimal('100'), currency='TWD', starts_at=timezone.now() - timedelta(days=2),
            ends_at=timezone.now() - timedelta(days=1), status=Auction.Status.ENDED,
        )
        order = Order.objects.create(
            auction=auction, buyer=self.other, source=Order.Source.BID, status=Order.Status.PAID,
            price=Decimal('100'), currency='TWD',
        )
        self.assertEqual(self.review(self.other, 5).status_code, 403)  # not completed yet
        Order.objects.filter(pk=order.pk).update(status=Order.Status.COMPLETED)
        self.assertEqual(self.review(self.other, 5).status_code, 201)


class PlanWorkflowTests(APITestCase):
    """
    Each plan end to end through the API, as a seller would hit it: how many listings, how many photos
    per listing, whether they may start auctions, and that nobody can switch plans themselves. The
    limits come from the Account model, so this checks every place that enforces them agrees.
    """
    PLANS = {
        # name: (account fields, max posts, max photos, may auction)
        'hobbyist': ({}, 5, 3, False),
        'commercial': ({'account_type': 'commercial'}, 20, 6, True),
        'commercial_paid': ({'account_type': 'commercial', 'is_paid_account': True}, 200, 12, True),
    }

    def setUp(self):
        from post.models import LiveAnimalPost, Species
        media_root = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, media_root, ignore_errors=True)
        override = override_settings(MEDIA_ROOT=media_root)
        override.enable()
        self.addCleanup(override.disable)
        self.species = Species.objects.create(name='Plan Pythons')
        LiveAnimalPost.objects.all().delete()  # ignore the sample listings from migration 0006

    def photo(self, name):
        buffer = io.BytesIO()
        Image.new('RGB', (4, 4)).save(buffer, format='PNG')
        return SimpleUploadedFile(name, buffer.getvalue(), content_type='image/png')

    def create_listing(self):
        return self.client.post(reverse('live-animal-list'), {
            'title': 'Plan check', 'description': 'd', 'contact_info': {}, 'species': self.species.id,
        }, format='json')

    def test_each_plan_gets_exactly_its_limits(self):
        from post.models import LiveAnimalPost

        for name, (fields, max_posts, max_photos, may_auction) in self.PLANS.items():
            with self.subTest(plan=name):
                seller = Account.objects.create_user(username=f'{name}_seller', email=f'{name}@example.com', password='pass1234', **fields)
                self.client.force_authenticate(seller)

                profile = self.client.get(reverse('profile')).data
                self.assertEqual((profile['max_post_count'], profile['max_images_per_post']), (max_posts, max_photos))
                self.assertEqual(profile['can_start_auction'], may_auction)

                # Fill the plan up to one below its cap directly, then the last post over the API.
                LiveAnimalPost.objects.bulk_create([
                    LiveAnimalPost(account=seller, species=self.species, title=f'{index}', description='d', contact_info='{}')
                    for index in range(max_posts - 1)
                ])
                last = self.create_listing()
                self.assertEqual(last.status_code, 201, last.data)
                self.assertEqual(self.client.get(reverse('profile')).data['remaining_post_count'], 0)
                over = self.create_listing()
                self.assertEqual(over.status_code, 400)
                self.assertIn(str(max_posts), str(over.data))

                photos_url = reverse('live-animal-photos', args=[last.data['id']])
                too_many = [self.photo(f'{index}.png') for index in range(max_photos + 1)]
                self.assertEqual(self.client.post(photos_url, {'photos': too_many}, format='multipart').status_code, 400)
                just_right = [self.photo(f'{index}.png') for index in range(max_photos)]
                self.assertEqual(self.client.post(photos_url, {'photos': just_right}, format='multipart').status_code, 200)

                auction = self.client.post(reverse('auction-list'), {}, format='json')
                self.assertEqual(auction.status_code, 400 if may_auction else 403)  # 400: past the paywall, then validated

                self.client.patch(reverse('profile'), {'account_type': 'commercial', 'is_paid_account': True}, format='json')
                seller.refresh_from_db()
                self.assertEqual((seller.account_type, seller.is_paid_account), (fields.get('account_type', 'hobbyist'), fields.get('is_paid_account', False)))


class PlanLimitSettingsTests(APITestCase):
    """Plan limits are settings (PLAN_*_MAX_LISTINGS / PLAN_*_MAX_PHOTOS), and staff set plans in the admin."""

    @override_settings(PLAN_HOBBYIST_MAX_LISTINGS=8, PLAN_HOBBYIST_MAX_PHOTOS=5, PLAN_PRO_MAX_PHOTOS=20)
    def test_limits_follow_the_settings_everywhere(self):
        hobbyist = Account.objects.create_user(username='keeper', email='keeper@example.com', password='pass1234')
        self.assertEqual((hobbyist.max_post_count, hobbyist.max_images_per_post), (8, 5))
        self.assertTrue(hobbyist.can_upload_images(5))
        self.assertFalse(hobbyist.can_upload_images(6))
        plans = {plan['id']: plan for plan in self.client.get(reverse('account-plans')).data}
        self.assertEqual(plans['hobbyist']['max_images_per_post'], 5)
        self.assertEqual(plans['commercial_paid']['max_images_per_post'], 20)
        self.client.force_authenticate(hobbyist)
        self.assertEqual(self.client.get(reverse('profile')).data['max_images_per_post'], 5)

    def test_staff_can_set_the_plan_in_the_admin(self):
        staff = Account.objects.create_superuser('boss', 'boss@example.com', 'pass1234')
        seller = Account.objects.create_user(username='breeder', email='breeder@example.com', password='pass1234')
        self.client.force_login(staff)
        page = self.client.get(reverse('admin:account_account_change', args=[seller.id]))
        self.assertContains(page, 'name="account_type"')
        self.assertContains(page, 'name="is_paid_account"')


class LegacyTokenAuthRetiredTests(APITestCase):
    def test_the_old_token_endpoints_are_gone(self):
        for path in ('/api/auth/register/', '/api/auth/login/', '/api/auth/logout/', '/api/auth/profile/'):
            self.assertEqual(self.client.post(path, {}).status_code, 404, path)

    def test_profile_and_plans_live_under_the_account_endpoints(self):
        self.assertEqual(reverse('profile'), '/api/v1/account/profile/')
        self.assertEqual(reverse('account-plans'), '/api/v1/account/plans/')

    def test_a_jwt_from_login_opens_the_profile(self):
        Account.objects.create_user(username='jwt_user', email='jwt@example.com', password='S3curePass!23')
        tokens = self.client.post(reverse('jwt-login'), {'username': 'jwt_user', 'password': 'S3curePass!23'}).data
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {tokens['access']}")
        response = self.client.get(reverse('profile'))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['username'], 'jwt_user')
        self.assertIn('remaining_post_count', response.data)


@override_settings(SMS_BACKEND='account.sms.LocMemSMSBackend', PHONE_CODE_RESEND_SECONDS=60)
class PhoneVerificationTests(APITestCase):
    def setUp(self):
        from .sms import LocMemSMSBackend

        LocMemSMSBackend.outbox.clear()
        self.outbox = LocMemSMSBackend.outbox
        self.account = Account.objects.create_user(username='bidder', email='bidder@example.com', password='pass1234')
        self.client.force_authenticate(self.account)

    def send(self, number='0912-345-678'):
        return self.client.post(reverse('phone-send-code'), {'phone_number': number}, format='json')

    def verify(self, code):
        return self.client.post(reverse('phone-verify'), {'code': code}, format='json')

    def sent_code(self):
        import re

        return re.search(r'\b(\d{6})\b', self.outbox[-1][1]).group(1)

    def test_normalizes_taiwan_mobile_numbers(self):
        from .phone import normalize_phone

        for raw in ('0912345678', '0912 345 678', '0912-345-678', '+886 912 345 678', '886912345678'):
            self.assertEqual(normalize_phone(raw), '0912345678', raw)
        for raw in ('', '12345', '0212345678', '091234567', '+1 415 555 0100'):
            self.assertIsNone(normalize_phone(raw), raw)

    def test_code_is_texted_and_verifies_the_number(self):
        response = self.send()
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['phone_number'], '0912345678')
        self.assertEqual(self.outbox[-1][0], '+886912345678')

        response = self.verify(self.sent_code())
        self.assertEqual(response.status_code, 200, response.data)
        self.assertTrue(response.data['phone_verified'])
        self.account.refresh_from_db()
        self.assertEqual(self.account.phone_number, '0912345678')
        self.assertTrue(self.account.phone_verified)

    def test_code_is_not_stored_in_plain_text(self):
        from .models import PhoneVerification

        self.send()
        verification = PhoneVerification.objects.get(account=self.account)
        self.assertNotIn(self.sent_code(), verification.code_hash)

    def test_invalid_number_is_refused(self):
        response = self.send('12345')
        self.assertEqual(response.status_code, 400)
        self.assertIn('phone_number', response.data)
        self.assertEqual(self.outbox, [])

    def test_wrong_codes_are_limited(self):
        self.send()
        code = self.sent_code()
        wrong = '000000' if code != '000000' else '111111'
        for _ in range(5):
            self.assertEqual(self.verify(wrong).status_code, 400)
        # Even the right code is refused now: a new one has to be sent.
        response = self.verify(code)
        self.assertEqual(response.status_code, 400)
        self.assertIn('code', response.data)
        self.account.refresh_from_db()
        self.assertFalse(self.account.phone_verified)

    def test_expired_code_is_refused(self):
        from .models import PhoneVerification

        self.send()
        PhoneVerification.objects.update(expires_at=timezone.now() - timedelta(seconds=1))
        self.assertEqual(self.verify(self.sent_code()).status_code, 400)

    def test_codes_cannot_be_resent_straight_away(self):
        self.assertEqual(self.send().status_code, 200)
        response = self.send()
        self.assertEqual(response.status_code, 400)
        self.assertEqual(len(self.outbox), 1)

    def test_a_number_verified_on_another_account_is_refused(self):
        other = Account.objects.create_user(username='other', email='other@example.com', password='pass1234')
        other.phone_number = '0912345678'
        other.phone_verified_at = timezone.now()
        other.save()
        response = self.send()
        self.assertEqual(response.status_code, 400)
        self.assertIn('phone_number', response.data)
        self.assertEqual(self.outbox, [])

    def test_changing_the_number_in_the_profile_clears_verification(self):
        self.send()
        self.verify(self.sent_code())
        response = self.client.patch(reverse('profile'), {'phone_number': '0987654321'}, format='json')
        self.assertEqual(response.status_code, 200, response.data)
        self.assertFalse(response.data['phone_verified'])
        # Saving the profile without touching the number keeps it verified.
        self.send('0987654321')
        self.verify(self.sent_code())
        response = self.client.patch(reverse('profile'), {'bio': 'Hi', 'phone_number': '0987654321'}, format='json')
        self.assertTrue(response.data['phone_verified'])

    def test_verified_flag_cannot_be_set_through_the_profile(self):
        response = self.client.patch(reverse('profile'), {'phone_verified': True, 'phone_number': '0912345678'}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertFalse(response.data['phone_verified'])

    def test_requires_sign_in(self):
        self.client.force_authenticate(None)
        self.assertIn(self.send().status_code, (401, 403))
        self.assertIn(self.verify('123456').status_code, (401, 403))
