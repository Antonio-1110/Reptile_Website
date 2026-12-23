from datetime import date

from django.urls import reverse
from rest_framework.test import APITestCase

from .models import VetClinic


class VetClinicListTests(APITestCase):
    def setUp(self):
        # The seed migration's starter list is covered by its own test; start these from empty.
        VetClinic.objects.all().delete()

    def make(self, name, city='TPE', **extra):
        return VetClinic.objects.create(name_zh=name, city=city, source_url='https://example.com/',
                                        checked_on=date(2026, 12, 1), **extra)

    def test_anyone_can_read_published_clinics_grouped_by_city(self):
        self.make('乙', city='TXG')
        self.make('甲', city='TPE', phone='02-1234-5678')
        self.make('草稿', is_published=False)
        response = self.client.get(reverse('vet-clinics'))
        self.assertEqual(response.status_code, 200)
        self.assertEqual([c['name_zh'] for c in response.data], ['甲', '乙'])
        self.assertEqual(response.data[0]['phone'], '02-1234-5678')
        self.assertEqual(response.data[0]['source_url'], 'https://example.com/')
        self.assertEqual(str(response.data[0]['checked_on']), '2026-12-01')

    def test_city_filter_narrows_the_list(self):
        self.make('臺北', city='TPE')
        self.make('臺中', city='TXG')
        response = self.client.get(reverse('vet-clinics'), {'city': 'TXG'})
        self.assertEqual([c['name_zh'] for c in response.data], ['臺中'])

    def test_unknown_city_returns_an_empty_list(self):
        self.make('臺北', city='TPE')
        response = self.client.get(reverse('vet-clinics'), {'city': 'XXX'})
        self.assertEqual(response.data, [])

    def test_nobody_can_write_through_the_api(self):
        response = self.client.post(reverse('vet-clinics'), {'name_zh': 'x'})
        self.assertEqual(response.status_code, 405)


class VetClinicSeedTests(APITestCase):
    def test_starter_list_is_published_with_a_source_for_every_clinic(self):
        clinics = VetClinic.objects.all()
        self.assertGreaterEqual(clinics.count(), 10)
        for clinic in clinics:
            self.assertTrue(clinic.source_url.startswith('http'), clinic.name_zh)
            self.assertTrue(clinic.phone, clinic.name_zh)
            self.assertTrue(clinic.is_published)
