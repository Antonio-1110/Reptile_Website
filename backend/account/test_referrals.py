from django.urls import reverse
from rest_framework.test import APITestCase

from .models import Account


class ReferralTests(APITestCase):
    def test_a_new_account_joined_with_an_invite_code_counts_for_the_inviter(self):
        inviter = Account.objects.create_user(username='inviter', email='inv@example.com', password='pass1234')
        self.client.force_authenticate(inviter)
        code = self.client.get(reverse('profile')).data['referral_code']
        self.assertEqual(len(code), 8)
        self.assertEqual(self.client.get(reverse('profile')).data['referral_code'], code)  # stable
        self.client.force_authenticate(None)
        response = self.client.post(reverse('jwt-register'), {
            'username': 'invitee', 'email': 'invitee@example.com', 'password': 'Sturdy-pass-123', 'referral_code': code.upper(),
        }, format='json')
        self.assertEqual(response.status_code, 201, response.data)
        self.assertEqual(Account.objects.get(username='invitee').referred_by, inviter)
        self.client.force_authenticate(inviter)
        self.assertEqual(self.client.get(reverse('profile')).data['referral_count'], 1)

    def test_an_unknown_code_does_not_stop_the_sign_up(self):
        response = self.client.post(reverse('jwt-register'), {
            'username': 'loner', 'email': 'loner@example.com', 'password': 'Sturdy-pass-123', 'referral_code': 'nope',
        }, format='json')
        self.assertEqual(response.status_code, 201)
        self.assertIsNone(Account.objects.get(username='loner').referred_by)
