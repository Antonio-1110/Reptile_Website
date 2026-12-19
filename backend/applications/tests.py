from django.contrib.admin.sites import AdminSite
from django.core import mail
from django.test import RequestFactory, override_settings
from django.urls import reverse
from rest_framework.test import APITestCase

from account.models import Account
from alerts.models import Alert

from .admin import SellerApplicationAdmin
from .models import SellerApplication

URL = reverse('seller-application')
FORM = {'plan': 'commercial', 'shop_name': 'Gecko Garden', 'animals': 'Leopard geckos, about 30 a season', 'links': 'fb.com/geckogarden'}


def make_account(username, **fields):
    return Account.objects.create_user(username=username, email=f'{username}@example.com', password='pass12345', **fields)


@override_settings(ADMINS=[('Staff', 'staff@example.com')])
class SellerApplicationApiTests(APITestCase):
    def setUp(self):
        self.seller = make_account('breeder')
        self.client.force_authenticate(self.seller)

    def apply(self, **changes):
        with self.captureOnCommitCallbacks(execute=True):
            return self.client.post(URL, {**FORM, **changes}, format='json')

    def test_a_hobbyist_can_apply_and_staff_are_emailed(self):
        response = self.apply()
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data['status'], 'pending')
        self.assertEqual(response.data['shop_name'], 'Gecko Garden')
        self.assertEqual(len(mail.outbox), 1)
        self.assertIn('breeder', mail.outbox[0].subject)
        self.assertIn('fb.com/geckogarden', mail.outbox[0].body)

    def test_applying_does_not_change_the_plan(self):
        self.apply(plan='pro')
        self.seller.refresh_from_db()
        self.assertEqual(self.seller.plan, 'hobbyist')

    def test_status_and_reason_cannot_be_set_by_the_applicant(self):
        response = self.apply(status='approved', decline_reason='x')
        self.assertEqual(response.data['status'], 'pending')
        self.assertEqual(response.data['decline_reason'], '')

    def test_a_second_application_waits_for_the_first(self):
        self.apply()
        response = self.apply(plan='pro')
        self.assertEqual(response.status_code, 400)
        self.assertIn('detail', response.data)
        self.assertEqual(SellerApplication.objects.count(), 1)

    def test_cannot_apply_for_the_plan_you_already_have_or_a_smaller_one(self):
        Account.objects.filter(pk=self.seller.pk).update(account_type='commercial')
        self.seller.refresh_from_db()
        self.assertEqual(self.apply(plan='commercial').status_code, 400)
        self.assertEqual(self.apply(plan='pro').status_code, 201)

    def test_shop_name_and_animals_are_required_and_plan_must_be_known(self):
        response = self.apply(shop_name='', animals='', plan='gold')
        self.assertEqual(response.status_code, 400)
        self.assertEqual(set(response.data), {'shop_name', 'animals', 'plan'})

    def test_get_returns_the_latest_application_or_404(self):
        self.assertEqual(self.client.get(URL).status_code, 404)
        self.apply()
        response = self.client.get(URL)
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['plan'], 'commercial')
        self.assertNotIn('decided_by', response.data)

    def test_other_accounts_never_see_an_application(self):
        self.apply()
        self.client.force_authenticate(make_account('someone'))
        self.assertEqual(self.client.get(URL).status_code, 404)

    def test_unverified_accounts_cannot_apply(self):
        Account.objects.filter(pk=self.seller.pk).update(email_verified=False)
        self.seller.refresh_from_db()
        self.assertEqual(self.apply().status_code, 403)

    def test_anonymous_visitors_are_refused(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(URL).status_code, 401)
        self.assertEqual(self.client.post(URL, FORM, format='json').status_code, 401)


class SellerApplicationReviewTests(APITestCase):
    def setUp(self):
        self.seller = make_account('breeder')
        self.staff = make_account('staff', is_staff=True, is_superuser=True)
        self.admin = SellerApplicationAdmin(SellerApplication, AdminSite())
        self.request = RequestFactory().post('/')
        self.request.user = self.staff
        self.admin.message_user = lambda *args, **kwargs: None

    def application(self, **fields):
        return SellerApplication.objects.create(account=self.seller, shop_name='Gecko Garden', animals='Geckos', **{'plan': 'commercial', **fields})

    def run_action(self, name, application):
        getattr(self.admin, name)(self.request, SellerApplication.objects.filter(pk=application.pk))
        application.refresh_from_db()
        self.seller.refresh_from_db()

    def test_approving_grants_the_plan_and_tells_the_seller(self):
        application = self.application()
        self.run_action('approve', application)
        self.assertEqual(application.status, 'approved')
        self.assertEqual(application.decided_by, self.staff)
        self.assertEqual(self.seller.plan, 'commercial')
        alert = Alert.objects.get(account=self.seller)
        self.assertEqual(alert.link, '/upgrade')
        self.assertIn('Commercial', alert.text['en']['title'])
        self.assertEqual(alert.text['zh-hant']['title'], '您的商業賣家帳號已開通')
        self.assertEqual(len(mail.outbox), 1)
        self.assertEqual(mail.outbox[0].to, ['breeder@example.com'])

    def test_approving_pro_sets_the_paid_tier(self):
        self.run_action('approve', self.application(plan='pro'))
        self.assertEqual(self.seller.plan, 'pro')

    def test_approving_never_downgrades(self):
        Account.objects.filter(pk=self.seller.pk).update(account_type='commercial', is_paid_account=True)
        application = self.application()
        self.run_action('approve', application)
        self.assertEqual(self.seller.plan, 'pro')
        self.assertEqual(application.status, 'approved')

    def test_declining_keeps_the_plan_and_shares_the_reason(self):
        application = self.application(decline_reason='Please add a link to your animals.')
        self.run_action('decline', application)
        self.assertEqual(application.status, 'declined')
        self.assertEqual(self.seller.plan, 'hobbyist')
        alert = Alert.objects.get(account=self.seller)
        self.assertIn('Please add a link to your animals.', alert.text['en']['body'])
        self.assertEqual(mail.outbox, [])

    def test_a_decided_application_is_not_decided_again(self):
        application = self.application()
        self.run_action('decline', application)
        self.run_action('approve', application)
        self.assertEqual(application.status, 'declined')
        self.assertEqual(self.seller.plan, 'hobbyist')
        self.assertEqual(Alert.objects.filter(account=self.seller).count(), 1)

    def test_the_seller_can_apply_again_after_a_decline(self):
        self.run_action('decline', self.application())
        self.client.force_authenticate(self.seller)
        response = self.client.post(URL, FORM, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertEqual(self.client.get(URL).data['status'], 'pending')
