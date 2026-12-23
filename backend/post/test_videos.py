import shutil
import struct
import tempfile
from datetime import timedelta
from decimal import Decimal

from django.core.files.storage import default_storage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from rest_framework.test import APITestCase

from account.models import Account
from market.models import ListingEvent

from . import videos
from .models import EquipmentPost, LiveAnimalPost, Species

TEMP_MEDIA = tempfile.mkdtemp()


def box(kind, payload=b''):
    return struct.pack('>I4s', 8 + len(payload), kind) + payload


def mp4(seconds=10, brand=b'isom', with_location=True):
    """A minimal MP4: ftyp, a moov with mvhd (and a phone's location box), and a little media data."""
    timescale = 1000
    mvhd = box(b'mvhd', bytes([0, 0, 0, 0]) + struct.pack('>IIII', 0, 0, timescale, int(seconds * timescale)) + bytes(80))
    udta = box(b'udta', box(b'\xa9xyz', b'+25.0330+121.5654/')) if with_location else b''
    return box(b'ftyp', brand + bytes(4) + brand) + box(b'moov', mvhd + udta) + box(b'mdat', bytes(64))


class VideoFileTests(APITestCase):
    def test_reads_the_length_and_kind(self):
        self.assertEqual(videos.inspect(mp4(12.5)), (12.5, '.mp4'))
        self.assertEqual(videos.inspect(mp4(3, brand=b'qt  '))[1], '.mov')

    def test_refuses_anything_that_isnt_an_mp4_or_mov(self):
        for data in (b'', b'GIF89a' + bytes(40), b'\x1a\x45\xdf\xa3' + bytes(40), bytes(40)):
            with self.subTest(data=data[:6]):
                with self.assertRaises(videos.VideoError):
                    videos.inspect(data)

    def test_removes_the_location_but_keeps_the_file_playable(self):
        cleaned = videos.without_metadata(mp4(10))
        self.assertNotIn(b'udta', cleaned)
        self.assertNotIn(b'+25.0330', cleaned)
        self.assertEqual(len(cleaned), len(mp4(10)))
        self.assertEqual(videos.inspect(cleaned), (10.0, '.mp4'))


@override_settings(MEDIA_ROOT=TEMP_MEDIA, LISTING_VIDEO_MAX_SECONDS=30, LISTING_VIDEO_MAX_MB=1)
class ListingVideoTests(APITestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TEMP_MEDIA, ignore_errors=True)

    def setUp(self):
        self.seller = Account.objects.create_user(username='videoseller', email='vs@example.com', password='pass12345')
        self.other = Account.objects.create_user(username='videoother', email='vo@example.com', password='pass12345')
        self.post = LiveAnimalPost.objects.create(
            account=self.seller, species=Species.objects.create(name='Video Geckos'), title='Gecko', contact_info='{}',
        )
        self.url = reverse('live-animal-video', args=[self.post.pk])

    def upload(self, data, name='clip.mp4'):
        return self.client.post(self.url, {'video': SimpleUploadedFile(name, data, content_type='video/mp4')}, format='multipart')

    def test_the_seller_uploads_a_short_video(self):
        self.client.force_authenticate(self.seller)
        response = self.upload(mp4(12))
        self.assertEqual(response.status_code, 200, response.data)
        self.assertEqual(response.data['video_seconds'], 12.0)
        self.post.refresh_from_db()
        name = self.post.video.split('/media/', 1)[1]
        with default_storage.open(name) as stored:
            self.assertNotIn(b'+25.0330', stored.read())

    def test_too_long_too_big_or_not_a_video_is_refused(self):
        self.client.force_authenticate(self.seller)
        self.assertIn('30', self.upload(mp4(45)).data['video'][0])
        self.assertEqual(self.upload(b'not a video at all, honestly').status_code, 400)
        big = mp4(5)[:-72] + box(b'mdat', bytes(1024 * 1024 + 10))
        self.assertEqual(self.upload(big).status_code, 400)
        self.post.refresh_from_db()
        self.assertEqual(self.post.video, '')

    def test_a_new_video_replaces_the_old_file_and_delete_removes_it(self):
        self.client.force_authenticate(self.seller)
        self.upload(mp4(5))
        self.post.refresh_from_db()
        first = self.post.video.split('/media/', 1)[1]
        self.upload(mp4(6))
        self.assertFalse(default_storage.exists(first))
        self.post.refresh_from_db()
        second = self.post.video.split('/media/', 1)[1]
        response = self.client.delete(self.url)
        self.assertEqual(response.data['video'], '')
        self.assertFalse(default_storage.exists(second))

    def test_only_the_seller_may_set_a_video(self):
        self.client.force_authenticate(self.other)
        self.assertEqual(self.upload(mp4(5)).status_code, 403)


class SharePhotoTests(APITestCase):
    def test_a_listing_without_a_stored_photo_gets_a_plain_square(self):
        seller = Account.objects.create_user(username='sharer', email='sh@example.com', password='pass12345')
        post = EquipmentPost.objects.create(account=seller, title='Tank', contact_info='{}', image='https://upload.wikimedia.org/x.jpg')
        response = self.client.get(reverse('equipment-share-photo', args=[post.pk]))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response['Content-Type'], 'image/jpeg')

    def test_hidden_listings_have_no_share_photo(self):
        seller = Account.objects.create_user(username='sharer2', email='sh2@example.com', password='pass12345')
        post = EquipmentPost.objects.create(account=seller, title='Tank', contact_info='{}', is_hidden=True)
        self.assertEqual(self.client.get(reverse('equipment-share-photo', args=[post.pk])).status_code, 404)


class PriceDropBadgeTests(APITestCase):
    def setUp(self):
        self.seller = Account.objects.create_user(username='dropper', email='dr@example.com', password='pass12345')
        self.post = LiveAnimalPost.objects.create(
            account=self.seller, species=Species.objects.create(name='Drop Pythons'), title='Python', contact_info='{}',
            price=Decimal('5000'),
        )

    def price_was(self):
        return self.client.get(reverse('live-animal-detail', args=[self.post.pk])).data['price_was']

    def test_a_recent_cut_shows_the_old_price(self):
        self.post.price = Decimal('4000')
        self.post.save()
        self.assertEqual(Decimal(self.price_was()), Decimal('5000'))
        listed = self.client.get(reverse('live-animal-list')).data['results'][0]
        self.assertEqual(Decimal(listed['price_was']), Decimal('5000'))

    def test_a_rise_or_an_old_cut_shows_nothing(self):
        self.post.price = Decimal('6000')
        self.post.save()
        self.assertIsNone(self.price_was())
        self.post.price = Decimal('3000')
        self.post.save()
        ListingEvent.objects.filter(kind=ListingEvent.Kind.PRICE_CHANGED).update(happened_at=timezone.now() - timedelta(days=30))
        self.assertIsNone(self.price_was())
