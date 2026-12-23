import io
import os
import shutil
import tempfile
from datetime import timedelta

from django.core.files.storage import default_storage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from django.utils import timezone
from PIL import ExifTags, Image
from rest_framework.test import APITestCase

from account.models import Account, UsernameChange
from post.models import EquipmentPost

from .models import BreedingAnimal, Shop


def make_image(name='photo.png', size=(40, 20)):
    buffer = io.BytesIO()
    Image.new('RGB', size, 'green').save(buffer, format='PNG')
    return SimpleUploadedFile(name, buffer.getvalue(), content_type='image/png')


def make_phone_photo(name='phone.jpg'):
    exif = Image.Exif()
    exif[ExifTags.Base.Model] = 'Pixel 9'
    gps = exif.get_ifd(ExifTags.IFD.GPSInfo)
    gps[ExifTags.GPS.GPSLatitudeRef] = 'N'
    gps[ExifTags.GPS.GPSLatitude] = (25.0, 2.0, 0.0)
    buffer = io.BytesIO()
    Image.new('RGB', (30, 20), 'green').save(buffer, format='JPEG', exif=exif)
    return SimpleUploadedFile(name, buffer.getvalue(), content_type='image/jpeg')


class ShopTestCase(APITestCase):
    def setUp(self):
        self.media = tempfile.mkdtemp()
        self.addCleanup(shutil.rmtree, self.media, ignore_errors=True)
        override = override_settings(MEDIA_ROOT=self.media)
        override.enable()
        self.addCleanup(override.disable)
        self.seller = self.make_account('gecko_garden', bio='Leopard geckos since 2015')
        EquipmentPost.objects.create(account=self.seller, title='Glass tank', description='40 gallons', contact_info='{}')
        self.other = self.make_account('someone_else')

    @staticmethod
    def make_account(username, **fields):
        return Account.objects.create_user(username=username, email=f'{username}@example.com', password='pass12345', **fields)

    def stored(self, url):
        name = url.split('/media/', 1)[1]
        return os.path.join(self.media, name)


class ShopPageLookupTests(ShopTestCase):
    def url(self, name):
        return reverse('seller-by-username', kwargs={'username': name})

    def test_finds_a_seller_by_username_ignoring_case(self):
        Shop.objects.create(account=self.seller, story='We breed tangerines.')
        BreedingAnimal.objects.create(account=self.seller, name='Mango', morph='Tangerine', sex='male')
        response = self.client.get(self.url('Gecko_Garden'))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['id'], self.seller.pk)
        self.assertEqual(response.data['shop']['story'], 'We breed tangerines.')
        self.assertEqual([a['name'] for a in response.data['shop']['breeding_animals']], ['Mango'])
        self.assertFalse(response.data['is_own'])

    def test_seller_pages_include_an_empty_shop_when_nothing_is_set_up(self):
        response = self.client.get(reverse('seller-profile', kwargs={'pk': self.seller.pk}))
        self.assertEqual(response.data['shop'], {'banner_url': None, 'story': '', 'breeding_animals': []})

    def test_the_seller_sees_their_page_as_their_own(self):
        self.client.force_authenticate(self.seller)
        self.assertTrue(self.client.get(self.url('gecko_garden')).data['is_own'])

    def test_accounts_that_never_listed_have_no_page(self):
        self.assertEqual(self.client.get(self.url('someone_else')).status_code, 404)
        self.assertEqual(self.client.get(self.url('nobody')).status_code, 404)

    def test_a_recently_given_up_username_still_finds_the_seller(self):
        UsernameChange.objects.create(account=self.seller, old_username='old_geckos', new_username='gecko_garden')
        response = self.client.get(self.url('old_geckos'))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.data['username'], 'gecko_garden')

    def test_an_old_username_stops_working_once_its_hold_ends(self):
        change = UsernameChange.objects.create(account=self.seller, old_username='old_geckos', new_username='gecko_garden')
        UsernameChange.objects.filter(pk=change.pk).update(changed_at=timezone.now() - timedelta(days=31))
        self.assertEqual(self.client.get(self.url('old_geckos')).status_code, 404)

    def test_suspended_sellers_have_no_page(self):
        Account.objects.filter(pk=self.seller.pk).update(is_active=False)
        self.assertEqual(self.client.get(self.url('gecko_garden')).status_code, 404)


class OwnShopTests(ShopTestCase):
    def test_signed_out_visitors_are_refused(self):
        self.assertEqual(self.client.get(reverse('shop')).status_code, 401)
        self.assertEqual(self.client.post(reverse('shop-banner'), {}).status_code, 401)

    def test_saving_the_story(self):
        self.client.force_authenticate(self.seller)
        response = self.client.patch(reverse('shop'), {'story': '  We hatch about 40 geckos a year.  '}, format='json')
        self.assertEqual(response.status_code, 200)
        self.assertEqual(Shop.objects.get(account=self.seller).story, 'We hatch about 40 geckos a year.')

    def test_story_has_a_length_limit(self):
        self.client.force_authenticate(self.seller)
        response = self.client.patch(reverse('shop'), {'story': 'x' * 2001}, format='json')
        self.assertEqual(response.status_code, 400)
        self.assertIn('story', response.data)

    def test_banner_upload_strips_location_and_replaces_the_old_banner(self):
        self.client.force_authenticate(self.seller)
        first = self.client.post(reverse('shop-banner'), {'banner': make_phone_photo()}, format='multipart')
        self.assertEqual(first.status_code, 200)
        first_path = self.stored(first.data['banner_url'])
        with Image.open(first_path) as stored:
            self.assertEqual(stored.format, 'WEBP')
            self.assertEqual(len(stored.getexif()), 0)
        second = self.client.post(reverse('shop-banner'), {'banner': make_image()}, format='multipart')
        self.assertEqual(second.status_code, 200)
        self.assertFalse(os.path.exists(first_path))
        self.assertTrue(os.path.exists(self.stored(second.data['banner_url'])))

    def test_large_banners_are_shrunk(self):
        self.client.force_authenticate(self.seller)
        response = self.client.post(reverse('shop-banner'), {'banner': make_image(size=(3000, 1000))}, format='multipart')
        with Image.open(self.stored(response.data['banner_url'])) as stored:
            self.assertEqual(stored.size, (2400, 800))

    def test_files_that_are_not_images_are_refused(self):
        self.client.force_authenticate(self.seller)
        upload = SimpleUploadedFile('banner.png', b'not an image', content_type='image/png')
        response = self.client.post(reverse('shop-banner'), {'banner': upload}, format='multipart')
        self.assertEqual(response.status_code, 400)
        self.assertIn('banner', response.data)
        self.assertEqual(self.client.post(reverse('shop-banner'), {}, format='multipart').status_code, 400)

    def test_removing_the_banner_deletes_the_file(self):
        self.client.force_authenticate(self.seller)
        path = self.stored(self.client.post(reverse('shop-banner'), {'banner': make_image()}, format='multipart').data['banner_url'])
        response = self.client.delete(reverse('shop-banner'))
        self.assertIsNone(response.data['banner_url'])
        self.assertFalse(os.path.exists(path))


class BreedingAnimalTests(ShopTestCase):
    def add(self, **fields):
        data = {'name': 'Mango', **fields}
        return self.client.post(reverse('shop-animals'), data, format='multipart')

    def test_adding_animals_with_a_photo_in_order(self):
        self.client.force_authenticate(self.seller)
        first = self.add(name='Mango', species='Leopard gecko', morph='Tangerine', sex='male', photo=make_phone_photo())
        self.assertEqual(first.status_code, 201)
        self.assertTrue(os.path.exists(self.stored(first.data['photo_url'])))
        self.add(name='Peach', sex='female')
        names = [animal['name'] for animal in self.client.get(reverse('shop-animals')).data]
        self.assertEqual(names, ['Mango', 'Peach'])

    def test_name_is_required_and_sex_must_be_known(self):
        self.client.force_authenticate(self.seller)
        self.assertIn('name', self.add(name='').data)
        self.assertIn('sex', self.add(sex='dragon').data)

    @override_settings(SHOP_MAX_BREEDING_ANIMALS=2)
    def test_the_number_of_animals_is_limited(self):
        self.client.force_authenticate(self.seller)
        self.add()
        self.add()
        response = self.add()
        self.assertEqual(response.status_code, 400)
        self.assertEqual(BreedingAnimal.objects.filter(account=self.seller).count(), 2)

    def test_editing_and_removing_a_photo(self):
        self.client.force_authenticate(self.seller)
        created = self.add(photo=make_image())
        path = self.stored(created.data['photo_url'])
        url = reverse('shop-animal-detail', kwargs={'pk': created.data['id']})
        response = self.client.patch(url, {'morph': 'Super snow', 'remove_photo': 'true'}, format='multipart')
        self.assertEqual(response.data['morph'], 'Super snow')
        self.assertIsNone(response.data['photo_url'])
        self.assertFalse(os.path.exists(path))

    def test_nobody_else_can_edit_or_delete_an_animal(self):
        animal = BreedingAnimal.objects.create(account=self.seller, name='Mango')
        url = reverse('shop-animal-detail', kwargs={'pk': animal.pk})
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.patch(url, {'name': 'Mine now'}, format='json').status_code, 404)
        self.assertEqual(self.client.delete(url).status_code, 404)
        animal.refresh_from_db()
        self.assertEqual(animal.name, 'Mango')

    def test_reordering(self):
        first = BreedingAnimal.objects.create(account=self.seller, name='Mango', position=0)
        second = BreedingAnimal.objects.create(account=self.seller, name='Peach', position=1)
        self.client.force_authenticate(self.seller)
        response = self.client.post(reverse('shop-animals-order'), {'ids': [second.pk, first.pk]}, format='json')
        self.assertEqual([animal['name'] for animal in response.data], ['Peach', 'Mango'])
        # Every animal exactly once, and only your own.
        theirs = BreedingAnimal.objects.create(account=self.other, name='Kiwi')
        for ids in ([first.pk], [first.pk, first.pk], [first.pk, second.pk, theirs.pk], 'nope'):
            with self.subTest(ids=ids):
                self.assertEqual(self.client.post(reverse('shop-animals-order'), {'ids': ids}, format='json').status_code, 400)

    def test_deleting_the_account_deletes_shop_images(self):
        self.client.force_authenticate(self.seller)
        banner = self.stored(self.client.post(reverse('shop-banner'), {'banner': make_image()}, format='multipart').data['banner_url'])
        photo = self.stored(self.add(photo=make_image()).data['photo_url'])
        EquipmentPost.objects.filter(account=self.seller).delete()
        self.seller.delete()
        self.assertFalse(os.path.exists(banner))
        self.assertFalse(os.path.exists(photo))


class ShopSharePreviewTests(ShopTestCase):
    def test_preview_names_the_seller_and_points_at_the_short_link(self):
        Shop.objects.create(account=self.seller, story='We breed tangerine leopard geckos in Taichung.')
        response = self.client.get(reverse('share-shop', kwargs={'username': 'gecko_garden'}))
        self.assertEqual(response.status_code, 200)
        body = response.content.decode()
        self.assertIn('gecko_garden · Reptilian', body)
        self.assertIn('We breed tangerine leopard geckos in Taichung.', body)
        self.assertIn('/@gecko_garden', body)
        self.assertNotIn('gecko_garden@example.com', body)

    def test_unknown_shops_get_the_generic_card(self):
        response = self.client.get(reverse('share-shop', kwargs={'username': 'someone_else'}))
        self.assertEqual(response.status_code, 404)
