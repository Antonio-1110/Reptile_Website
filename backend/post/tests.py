import json
import io
import shutil
import tempfile
from pathlib import Path

from django.core import mail
from django.core.management import call_command
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import override_settings
from django.urls import reverse
from unittest import mock
from PIL import ExifTags, Image
from rest_framework.test import APITestCase

from account.models import Account
from alerts.models import Alert
from .models import ContactRequest, EquipmentPost, Favorite, LineChatReveal, LiveAnimalPost, Report, SavedSearch, Species, SpeciesAlias, SpeciesRequest


class PostLimitTests(APITestCase):
	def setUp(self):
		self.account = Account.objects.create_user(
			username='seller',
			email='seller@example.com',
			password='pass1234',
		)
		self.species = Species.objects.create(name='Ball Pythons')
		self.client.force_authenticate(self.account)

	def post_payload(self, **overrides):
		payload = {
			'title': 'Ball Python',
			'description': 'Healthy animal',
			'price': '450.00',
			'location': 'TPE',
			'species': self.species.id,
			'sex': 'unsexed',
			'life_stage': 'adult',
			'shipping_methods': ['localPickup'],
		}
		payload.update(overrides)
		return payload

	def test_a_quick_listing_needs_no_description(self):
		# The photo-first flow posts with only photos, species, price and place.
		payload = self.post_payload()
		del payload['description']
		response = self.client.post(reverse('live-animal-list'), payload, format='json')

		self.assertEqual(response.status_code, 201, response.data)
		self.assertEqual(LiveAnimalPost.objects.get().description, '')

	def test_an_empty_description_is_accepted(self):
		response = self.client.post(reverse('live-animal-list'), self.post_payload(description=''), format='json')

		self.assertEqual(response.status_code, 201, response.data)

	def test_a_title_is_still_required(self):
		response = self.client.post(reverse('live-animal-list'), self.post_payload(title=''), format='json')

		self.assertEqual(response.status_code, 400)
		self.assertIn('title', response.data)

	def test_hobbyist_cannot_create_a_sixth_post(self):
		for index in range(self.account.max_post_count):
			LiveAnimalPost.objects.create(
				account=self.account,
				species=self.species,
				title=f'Existing {index}',
				description='Existing animal',
				contact_info='{}',
			)

		response = self.client.post(
			reverse('live-animal-list'),
			self.post_payload(),
			format='json',
		)

		self.assertEqual(response.status_code, 400)
		self.assertIn('Post limit reached', str(response.data))

	def test_listing_json_cannot_set_photo_urls(self):
		# Photos only go through the photos action, which checks the image limit and that each
		# kept URL is the listing's own; the JSON body can't point a listing at other URLs.
		response = self.client.post(
			reverse('live-animal-list'),
			self.post_payload(image='https://example.com/cover.jpg', gallery=['https://example.com/one.jpg']),
			format='json',
		)

		self.assertEqual(response.status_code, 201)
		post = LiveAnimalPost.objects.get(pk=response.data['id'])
		self.assertEqual(post.image, '')
		self.assertEqual(post.gallery, [])

		response = self.client.patch(
			reverse('live-animal-detail', args=[post.id]),
			{'gallery': ['https://example.com/one.jpg'], 'image': 'https://example.com/cover.jpg'},
			format='json',
		)

		self.assertEqual(response.status_code, 200)
		post.refresh_from_db()
		self.assertEqual(post.image, '')
		self.assertEqual(post.gallery, [])

	def test_listing_can_be_created_without_contact_info(self):
		response = self.client.post(reverse('live-animal-list'), self.post_payload(), format='json')

		self.assertEqual(response.status_code, 201)
		self.assertEqual(response.data['contact_info'], {})

	def test_editing_a_listing_over_a_lowered_image_limit_still_saves(self):
		# A seller whose plan now allows fewer photos can still edit or mark the listing sold.
		post = LiveAnimalPost.objects.create(
			account=self.account,
			species=self.species,
			title='Existing animal',
			description='Existing animal',
			contact_info='{}',
			image='https://example.com/one.jpg',
			gallery=[f'https://example.com/{index}.jpg' for index in range(self.account.max_images_per_post + 1)],
		)

		response = self.client.patch(reverse('live-animal-detail', args=[post.id]), {'status': 'sold'}, format='json')

		self.assertEqual(response.status_code, 200)

	def test_seller_cannot_update_another_sellers_post(self):
		post = LiveAnimalPost.objects.create(
			account=self.account,
			species=self.species,
			title='Existing animal',
			description='Existing animal',
			contact_info='{}',
		)
		other_account = Account.objects.create_user(
			username='other-seller',
			email='other@example.com',
			password='pass1234',
		)
		self.client.force_authenticate(other_account)

		response = self.client.patch(
			reverse('live-animal-detail', args=[post.id]),
			{'title': 'Unauthorized update'},
			format='json',
		)

		self.assertEqual(response.status_code, 403)
		post.refresh_from_db()
		self.assertEqual(post.title, 'Existing animal')

	def test_owner_can_update_own_post(self):
		post = LiveAnimalPost.objects.create(
			account=self.account,
			species=self.species,
			title='Existing animal',
			description='Existing animal',
			contact_info='{}',
		)

		response = self.client.patch(
			reverse('live-animal-detail', args=[post.id]),
			{'title': 'Updated title'},
			format='json',
		)

		self.assertEqual(response.status_code, 200)
		post.refresh_from_db()
		self.assertEqual(post.title, 'Updated title')

	def test_owner_can_delete_own_post(self):
		post = LiveAnimalPost.objects.create(
			account=self.account,
			species=self.species,
			title='Existing animal',
			description='Existing animal',
			contact_info='{}',
		)

		response = self.client.delete(reverse('live-animal-detail', args=[post.id]))

		self.assertEqual(response.status_code, 204)
		self.assertFalse(LiveAnimalPost.objects.filter(id=post.id).exists())

	def test_non_owner_cannot_delete_post(self):
		post = LiveAnimalPost.objects.create(
			account=self.account,
			species=self.species,
			title='Existing animal',
			description='Existing animal',
			contact_info='{}',
		)
		other_account = Account.objects.create_user(
			username='other-seller-2',
			email='other2@example.com',
			password='pass1234',
		)
		self.client.force_authenticate(other_account)

		response = self.client.delete(reverse('live-animal-detail', args=[post.id]))

		self.assertEqual(response.status_code, 403)
		self.assertTrue(LiveAnimalPost.objects.filter(id=post.id).exists())


class MyListingsTests(APITestCase):
	def setUp(self):
		self.account = Account.objects.create_user(
			username='seller',
			email='seller@example.com',
			password='pass1234',
		)
		self.other_account = Account.objects.create_user(
			username='other-seller',
			email='other@example.com',
			password='pass1234',
		)
		self.species = Species.objects.create(name='Ball Pythons')
		LiveAnimalPost.objects.create(
			account=self.account, species=self.species, title='Mine', description='d', contact_info='{}',
		)
		LiveAnimalPost.objects.create(
			account=self.other_account, species=self.species, title='Not mine', description='d', contact_info='{}',
		)
		EquipmentPost.objects.create(
			account=self.account, title='My tank', description='d', contact_info='{}',
		)

	def test_anonymous_user_cannot_list_own_listings(self):
		response = self.client.get(reverse('live-animal-mine'))
		self.assertEqual(response.status_code, 401)

	def test_mine_returns_only_own_live_animal_listings(self):
		self.client.force_authenticate(self.account)
		response = self.client.get(reverse('live-animal-mine'))

		self.assertEqual(response.status_code, 200)
		results = response.data.get('results', response.data)
		self.assertEqual([item['title'] for item in results], ['Mine'])

	def test_mine_returns_only_own_equipment_listings(self):
		self.client.force_authenticate(self.account)
		response = self.client.get(reverse('equipment-mine'))

		self.assertEqual(response.status_code, 200)
		results = response.data.get('results', response.data)
		self.assertEqual([item['title'] for item in results], ['My tank'])


class ContactAndReportTests(APITestCase):
	def setUp(self):
		self.seller = Account.objects.create_user(
			username='seller',
			email='seller@example.com',
			password='pass1234',
		)
		self.buyer = Account.objects.create_user(
			username='buyer',
			email='buyer@example.com',
			password='pass1234',
		)
		self.species = Species.objects.create(name='Ball Pythons')
		self.post = LiveAnimalPost.objects.create(
			account=self.seller,
			species=self.species,
			title='Friendly Ball Python',
			description='Healthy animal',
			contact_info='{"phone": "0912345678", "email": "seller@example.com"}',
		)

	def test_equipment_contact_and_report_work_like_live_animals(self):
		gear = EquipmentPost.objects.create(account=self.seller, title='Heat Mat', description='d', contact_info='{}')
		self.client.force_authenticate(self.buyer)
		self.assertEqual(self.client.get(reverse('equipment-contact', args=[gear.id])).status_code, 200)
		self.assertIn(self.client.post(reverse('equipment-contact', args=[gear.id])).status_code, (200, 201))
		self.assertTrue(ContactRequest.objects.filter(requester=self.buyer, equipment_post=gear).exists())
		self.assertIn(self.client.post(reverse('equipment-report', args=[gear.id])).status_code, (200, 201))
		self.assertTrue(Report.objects.filter(reporter=self.buyer, equipment_post=gear).exists())

	def test_anonymous_user_cannot_request_contact(self):
		response = self.client.post(reverse('live-animal-contact', args=[self.post.id]))
		self.assertEqual(response.status_code, 401)

	def test_seller_cannot_request_contact_for_own_listing(self):
		self.client.force_authenticate(self.seller)
		response = self.client.post(reverse('live-animal-contact', args=[self.post.id]))
		self.assertEqual(response.status_code, 400)
		self.assertEqual(self.client.get(reverse('live-animal-contact', args=[self.post.id])).status_code, 400)

	def test_contact_preview_shows_the_buyers_own_details(self):
		self.buyer.phone_number = '0987654321'
		self.buyer.line_id = 'buyerline'
		self.buyer.save()
		self.client.force_authenticate(self.buyer)
		response = self.client.get(reverse('live-animal-contact', args=[self.post.id]))

		self.assertEqual(response.status_code, 200)
		self.assertEqual(response.data['contact']['phone'], '0987654321')
		self.assertEqual(response.data['contact']['line'], 'buyerline')
		self.assertFalse(response.data['already_sent'])
		self.assertEqual(len(mail.outbox), 0)

	def test_shared_details_label_the_username_and_a_real_name_separately(self):
		# A buyer who never set a name is shown by username, not passed off as their name.
		self.client.force_authenticate(self.buyer)
		contact = self.client.get(reverse('live-animal-contact', args=[self.post.id])).data['contact']
		self.assertEqual(contact['username'], self.buyer.username)
		self.assertNotIn('name', contact)

		self.buyer.first_name = 'Mei'
		self.buyer.save()
		contact = self.client.get(reverse('live-animal-contact', args=[self.post.id])).data['contact']
		self.assertEqual(contact['name'], 'Mei')

	def test_contact_sends_the_buyers_details_and_never_reveals_the_sellers(self):
		self.buyer.phone_number = '0987654321'
		self.buyer.save()
		self.client.force_authenticate(self.buyer)
		response = self.client.post(reverse('live-animal-contact', args=[self.post.id]))

		self.assertEqual(response.status_code, 200)
		self.assertNotIn('0912345678', str(response.data))
		self.assertNotIn('contact_info', response.data)
		self.assertEqual(response.data['contact']['phone'], '0987654321')
		# The details wait in the seller's Inquiries page; nothing is emailed to either side (#91).
		self.assertEqual(mail.outbox, [])
		self.assertEqual(ContactRequest.objects.filter(requester=self.buyer, live_animal_post=self.post).count(), 1)

	def test_repeated_contact_request_is_recorded_once(self):
		self.client.force_authenticate(self.buyer)
		self.client.post(reverse('live-animal-contact', args=[self.post.id]))
		response = self.client.post(reverse('live-animal-contact', args=[self.post.id]))

		self.assertEqual(response.status_code, 200)
		self.assertEqual(ContactRequest.objects.filter(requester=self.buyer, live_animal_post=self.post).count(), 1)
		self.assertTrue(self.client.get(reverse('live-animal-contact', args=[self.post.id])).data['already_sent'])

	def test_anonymous_user_cannot_report_listing(self):
		response = self.client.post(reverse('live-animal-report', args=[self.post.id]))
		self.assertEqual(response.status_code, 401)

	def test_seller_cannot_report_own_listing(self):
		self.client.force_authenticate(self.seller)
		response = self.client.post(reverse('live-animal-report', args=[self.post.id]))
		self.assertEqual(response.status_code, 400)

	def test_buyer_can_report_listing(self):
		self.client.force_authenticate(self.buyer)
		response = self.client.post(reverse('live-animal-report', args=[self.post.id]))

		self.assertEqual(response.status_code, 200)
		self.assertEqual(Report.objects.filter(reporter=self.buyer, live_animal_post=self.post).count(), 1)

	def test_repeated_report_does_not_create_duplicate(self):
		self.client.force_authenticate(self.buyer)
		self.client.post(reverse('live-animal-report', args=[self.post.id]))
		response = self.client.post(reverse('live-animal-report', args=[self.post.id]))

		self.assertEqual(response.status_code, 200)
		self.assertEqual(Report.objects.filter(reporter=self.buyer, live_animal_post=self.post).count(), 1)


class SeedDemoCommandTests(APITestCase):
	def run_seed(self, *args):
		from io import StringIO
		from django.core.management import call_command
		call_command('seed_demo', *args, stdout=StringIO())

	def demo_accounts(self):
		from post.management.commands.seed_demo import DEMO_EMAIL_DOMAIN
		return Account.objects.filter(email__endswith=f'@{DEMO_EMAIL_DOMAIN}')

	def test_seeded_sellers_respect_post_and_image_limits(self):
		self.run_seed()

		self.assertEqual(self.demo_accounts().count(), 13)
		self.assertGreaterEqual(LiveAnimalPost.objects.count(), 50)
		for account in self.demo_accounts():
			posts = account.liveanimalpost_posts.count() + account.equipmentpost_posts.count()
			self.assertLessEqual(posts, account.max_post_count, account.username)
			for post in account.liveanimalpost_posts.all():
				self.assertTrue(account.can_upload_images(len(post.gallery) + bool(post.image)), post.title)
				self.assertIn(post.location, dict(LiveAnimalPost.Locations.choices))

	def test_seeded_auctions_follow_auction_rules(self):
		from auction.models import Auction, Deposit
		self.run_seed()

		auctions = Auction.objects.all()
		self.assertTrue(auctions.filter(status=Auction.Status.ACTIVE, bids__isnull=False).exists())
		self.assertTrue(auctions.filter(status=Auction.Status.ENDED, winning_bid__isnull=False).exists())
		for auction in auctions:
			self.assertTrue(auction.seller.can_start_auction, auction)
			amounts = [bid.amount for bid in auction.bids.order_by('created_at')]
			self.assertEqual(amounts, sorted(amounts), auction)
			if amounts:
				self.assertGreaterEqual(amounts[0], auction.starting_price)
			for bid in auction.bids.all():
				self.assertNotEqual(bid.bidder_id, auction.seller_id)
				if auction.status == Auction.Status.ACTIVE:
					self.assertEqual(bid.deposit.status, Deposit.Status.HELD, auction)
				elif bid.bidder_id == auction.winning_bid.bidder_id:
					# Held while the winner still owes the rest; applied to the price once they've paid.
					self.assertIn(bid.deposit.status, (Deposit.Status.HELD, Deposit.Status.CAPTURED), auction)
				else:
					self.assertEqual(bid.deposit.status, Deposit.Status.RELEASED, auction)
			if auction.status == Auction.Status.ENDED and auction.winning_bid:
				self.assertEqual(auction.orders.get().buyer, auction.winning_bid.bidder)

	def test_seeded_users_can_log_in_with_demo_password(self):
		from post.management.commands.seed_demo import DEMO_PASSWORD
		self.run_seed()

		response = self.client.post(reverse('jwt-login'), {'username': 'buyer_amy', 'password': DEMO_PASSWORD})

		self.assertEqual(response.status_code, 200)

	def test_reset_recreates_demo_data_without_touching_real_accounts(self):
		real = Account.objects.create_user(username='real-user', email='real@example.com', password='pass12345')
		self.run_seed()
		first_count = LiveAnimalPost.objects.count()

		self.run_seed('--reset')

		self.assertEqual(LiveAnimalPost.objects.count(), first_count)
		self.assertTrue(Account.objects.filter(pk=real.pk).exists())

	def test_delete_removes_only_demo_data(self):
		real = Account.objects.create_user(username='real-user', email='real@example.com', password='pass12345')
		posts_before = LiveAnimalPost.objects.count()  # migration 0006 ships a few sample listings
		self.run_seed()

		self.run_seed('--delete')

		self.assertFalse(self.demo_accounts().exists())
		self.assertEqual(LiveAnimalPost.objects.count(), posts_before)
		self.assertTrue(Account.objects.filter(pk=real.pk).exists())


class LiveAnimalFilterTests(APITestCase):
	def setUp(self):
		from datetime import timedelta
		from django.utils import timezone
		seller = Account.objects.create_user(
			username='filter-seller', email='filter@example.com', password='pass12345',
			account_type=Account.AccountType.COMMERCIAL, is_paid_account=True,
		)
		python = Species.objects.create(name='Filter Pythons')
		gecko = Species.objects.create(name='Filter Geckos')
		LiveAnimalPost.objects.all().delete()  # ignore the sample listings from migration 0006

		def make(title, species, **fields):
			days_old = fields.pop('days_old', 0)
			post = LiveAnimalPost.objects.create(
				account=seller, species=species, title=title, description='d', contact_info='{}', **fields,
			)
			LiveAnimalPost.objects.filter(pk=post.pk).update(created_at=timezone.now() - timedelta(days=days_old, hours=1))
			return post

		self.pied = make('Pied Python', python, sex='1.0', life_stage='adult', location='TPE', price=9000,
			size_cm=120, weight_grams=1500, age_years=4, genetics='Pastel/Pied', diets=['frozenThawed'],
			shipping_methods=['shipping'], days_old=40)
		self.hatchling = make('Normal Python', python, sex='unsexed', life_stage='hatchling', location='KHH', price=1500,
			size_cm=40, weight_grams=90, age_years=0.2, diets=['live'], shipping_methods=['localPickup'], days_old=2)
		self.gecko = make('Lilly White Gecko', gecko, sex='0.1', life_stage='juvenile', location='TPE', price=6000,
			size_cm=12, weight_grams=10, age_years=0.5, genetics='Lilly White', diets=['pellets', 'live'],
			shipping_methods=['localPickup', 'shipping'], days_old=10)

	def titles(self, **params):
		response = self.client.get(reverse('live-animal-list'), params)
		self.assertEqual(response.status_code, 200)
		return sorted(item['title'] for item in response.data['results'])

	def test_multi_value_and_exclude_filters(self):
		self.assertEqual(self.titles(sex='1.0,unsexed'), ['Normal Python', 'Pied Python'])
		self.assertEqual(self.titles(life_stage='juvenile,hatchling'), ['Lilly White Gecko', 'Normal Python'])
		self.assertEqual(self.titles(life_stage_exclude='adult'), ['Lilly White Gecko', 'Normal Python'])
		self.assertEqual(self.titles(location='TPE'), ['Lilly White Gecko', 'Pied Python'])
		self.assertEqual(self.titles(location_exclude='TPE'), ['Normal Python'])

	def test_range_filters(self):
		self.assertEqual(self.titles(price_min=2000, price_max=8000), ['Lilly White Gecko'])
		self.assertEqual(self.titles(size_min=100), ['Pied Python'])
		self.assertEqual(self.titles(weight_max=100), ['Lilly White Gecko', 'Normal Python'])
		self.assertEqual(self.titles(age_min=0.3, age_max=1), ['Lilly White Gecko'])

	def test_posted_days_matches_posted_days_field(self):
		self.assertEqual(self.titles(posted_days_max=2), ['Normal Python'])
		self.assertEqual(self.titles(posted_days_min=10), ['Lilly White Gecko', 'Pied Python'])
		self.assertEqual(self.titles(posted_days_min=3, posted_days_max=39), ['Lilly White Gecko'])

	def test_json_list_filters(self):
		self.assertEqual(self.titles(diets='live'), ['Lilly White Gecko', 'Normal Python'])
		self.assertEqual(self.titles(diets='pellets,frozenThawed'), ['Lilly White Gecko', 'Pied Python'])
		self.assertEqual(self.titles(diets_exclude='live'), ['Pied Python'])
		self.assertEqual(self.titles(shipping='shipping'), ['Lilly White Gecko', 'Pied Python'])
		self.assertEqual(self.titles(shipping_exclude='shipping'), ['Normal Python'])

	def test_search_species_and_genes(self):
		self.assertEqual(self.titles(search='geckos'), ['Lilly White Gecko'])
		self.assertEqual(self.titles(search='pied'), ['Pied Python'])
		self.assertEqual(self.titles(species_name='filter pythons'), ['Normal Python', 'Pied Python'])
		self.assertEqual(self.titles(genes='Pastel,Pied'), ['Pied Python'])
		self.assertEqual(self.titles(genes='Pastel,Lilly White'), [])

	def test_several_species_at_once(self):
		self.assertEqual(self.titles(species_name='Filter Pythons,filter geckos'), ['Lilly White Gecko', 'Normal Python', 'Pied Python'])
		self.assertEqual(self.titles(species_name='Filter Geckos,Unknown Things'), ['Lilly White Gecko'])
		self.assertEqual(self.titles(species_name='Filter Geckos', sex='1.0'), [])
		self.assertEqual(self.titles(species_name='Filter Pythons', search='pied'), ['Pied Python'])
		python = Species.objects.get(name='Filter Pythons')
		self.assertEqual(len(self.titles(species=f'{python.id}')), 2)

	def test_species_can_be_found_by_their_chinese_name(self):
		SpeciesAlias.objects.create(species=Species.objects.get(name='Filter Geckos'), name='測試守宮')
		self.assertEqual(self.titles(search='測試守宮'), ['Lilly White Gecko'])

	def test_the_species_list_counts_public_listings_for_sale(self):
		LiveAnimalPost.objects.filter(title='Normal Python').update(status=LiveAnimalPost.Status.SOLD)
		LiveAnimalPost.objects.filter(title='Lilly White Gecko').update(is_hidden=True)
		counts, url = {}, reverse('species-list')
		while url:
			response = self.client.get(url)
			counts.update({item['name']: item['listing_count'] for item in response.data['results']})
			url = response.data['next']
		self.assertEqual(counts['Filter Pythons'], 1)
		self.assertEqual(counts['Filter Geckos'], 0)

	def test_results_are_paginated_with_total_count(self):
		response = self.client.get(reverse('live-animal-list'), {'location': 'TPE'})
		self.assertEqual(response.data['count'], 2)
		self.assertIsNone(response.data['next'])


class EquipmentFilterTests(APITestCase):
	def setUp(self):
		from datetime import timedelta
		from django.utils import timezone
		seller = Account.objects.create_user(
			username='gear-seller', email='gear@example.com', password='pass12345',
			account_type=Account.AccountType.COMMERCIAL, is_paid_account=True,
		)

		def make(title, **fields):
			days_old = fields.pop('days_old', 0)
			post = EquipmentPost.objects.create(account=seller, title=title, description='d', contact_info='{}', **fields)
			EquipmentPost.objects.filter(pk=post.pk).update(created_at=timezone.now() - timedelta(days=days_old, hours=1))
			return post

		make('Glass Terrarium', category='enclosure', condition=2, location='TPE', price=4000,
			shipping_methods=['localPickup'], days_old=20)
		make('UVB Kit', category='lighting', condition=1, location='KHH', price=2500,
			shipping_methods=['localPickup', 'shipping'], days_old=1)
		make('Broken Heat Mat', category='heating', condition=0, location='TPE', price=100,
			shipping_methods=['shipping'], days_old=5)

	def titles(self, **params):
		response = self.client.get(reverse('equipment-list'), params)
		self.assertEqual(response.status_code, 200)
		return sorted(item['title'] for item in response.data['results'])

	def test_category_and_condition_filters(self):
		self.assertEqual(self.titles(category='enclosure,lighting'), ['Glass Terrarium', 'UVB Kit'])
		self.assertEqual(self.titles(category_exclude='enclosure'), ['Broken Heat Mat', 'UVB Kit'])
		self.assertEqual(self.titles(condition='1,2'), ['Glass Terrarium', 'UVB Kit'])

	def test_shared_listing_filters(self):
		self.assertEqual(self.titles(price_min=1000, price_max=3000), ['UVB Kit'])
		self.assertEqual(self.titles(location_exclude='TPE'), ['UVB Kit'])
		self.assertEqual(self.titles(shipping='shipping'), ['Broken Heat Mat', 'UVB Kit'])
		self.assertEqual(self.titles(posted_days_min=3), ['Broken Heat Mat', 'Glass Terrarium'])
		self.assertEqual(self.titles(search='terrarium'), ['Glass Terrarium'])

	def test_unknown_category_is_rejected_on_create(self):
		seller = Account.objects.get(username='gear-seller')
		self.client.force_authenticate(seller)
		response = self.client.post(reverse('equipment-list'), {
			'title': 'Mystery', 'description': 'd', 'contact_info': '{}', 'category': 'spaceship',
		}, format='json')
		self.assertEqual(response.status_code, 400)
		self.assertIn('category', response.data)

	def test_equipment_accepts_contact_info_object_like_the_editor_sends(self):
		seller = Account.objects.get(username='gear-seller')
		self.client.force_authenticate(seller)
		response = self.client.post(reverse('equipment-list'), {
			'title': 'Heat Lamp', 'description': 'd', 'contact_info': {}, 'category': 'heating',
		}, format='json')
		self.assertEqual(response.status_code, 201, response.data)

	def test_detail_has_public_seller_fields_but_no_contact_details(self):
		post = EquipmentPost.objects.get(title='UVB Kit')
		data = self.client.get(reverse('equipment-detail', args=[post.id])).data
		self.assertEqual(data['seller']['display_name'], post.account.get_display_name())
		self.assertEqual(data['posted_days'], 1)
		self.assertIn('seller_rating', data['seller'])
		self.assertNotIn('contact_info', data)
		self.assertNotIn('email', data['seller'])

	def test_category_is_saved_and_returned(self):
		seller = Account.objects.get(username='gear-seller')
		self.client.force_authenticate(seller)
		response = self.client.post(reverse('equipment-list'), {
			'title': 'Carrier', 'description': 'd', 'contact_info': '{}', 'category': 'transport', 'condition': 2,
		}, format='json')
		self.assertEqual(response.status_code, 201, response.data)
		self.assertEqual(response.data['category'], 'transport')
		self.assertEqual(EquipmentPost.objects.get(pk=response.data['id']).category, 'transport')


class InquiryTests(APITestCase):
	def setUp(self):
		self.seller = Account.objects.create_user(username='seller', email='seller@example.com', password='pass1234', first_name='Lin')
		self.buyer = Account.objects.create_user(username='buyer', email='buyer@example.com', password='pass1234')
		self.buyer.contact_email = 'buyer.contact@example.com'
		self.buyer.phone_number = '0987654321'
		self.buyer.save()
		self.seller.phone_number = '0912345678'
		self.seller.save()
		self.post = LiveAnimalPost.objects.create(
			account=self.seller, species=Species.objects.create(name='Ball Pythons'),
			title='Friendly Ball Python', description='d', contact_info='{}',
		)
		self.gear = EquipmentPost.objects.create(account=self.seller, title='Heat Mat', description='d', contact_info='{}')

	def send_inquiry(self, post=None, category='live-animal'):
		self.client.force_authenticate(self.buyer)
		self.client.post(reverse(f'{category}-contact', args=[(post or self.post).id]))
		return ContactRequest.objects.latest('id')

	def test_seller_sees_received_inquiries_with_the_buyers_details(self):
		inquiry = self.send_inquiry()
		self.client.force_authenticate(self.seller)
		response = self.client.get(reverse('inquiry-list'), {'role': 'seller'})

		self.assertEqual(response.status_code, 200)
		row = response.data['results'][0]
		self.assertEqual(row['id'], inquiry.id)
		self.assertEqual(row['role'], 'seller')
		self.assertEqual(row['listing'], {'id': self.post.id, 'category': 'live_animal', 'title': 'Friendly Ball Python', 'image': ''})
		self.assertEqual(row['buyer']['phone'], '0987654321')
		self.assertIsNone(row['replied_at'])

	def test_buyer_sees_sent_inquiries_without_the_sellers_details(self):
		self.send_inquiry(self.gear, 'equipment')
		response = self.client.get(reverse('inquiry-list'), {'role': 'buyer'})

		row = response.data['results'][0]
		self.assertEqual(row['role'], 'buyer')
		self.assertEqual(row['listing']['category'], 'equipment')
		self.assertEqual(row['seller']['username'], 'seller')
		self.assertIsNone(row['buyer'])
		self.assertNotIn('0912345678', str(response.data))
		self.assertNotIn('seller@example.com', str(response.data))

	def test_role_filter_and_other_peoples_inquiries(self):
		self.send_inquiry()
		self.assertEqual(self.client.get(reverse('inquiry-list'), {'role': 'seller'}).data['count'], 0)
		self.assertEqual(self.client.get(reverse('inquiry-list')).data['count'], 1)

		stranger = Account.objects.create_user(username='stranger', email='s@example.com', password='pass1234')
		self.client.force_authenticate(stranger)
		self.assertEqual(self.client.get(reverse('inquiry-list')).data['count'], 0)

	def test_anonymous_user_cannot_see_inquiries(self):
		self.assertEqual(self.client.get(reverse('inquiry-list')).status_code, 401)

	def test_marking_replied_shows_on_the_buyers_side_without_email(self):
		inquiry = self.send_inquiry()
		self.client.force_authenticate(self.seller)
		url = reverse('inquiry-replied', args=[inquiry.id])

		response = self.client.post(url)
		self.assertEqual(response.status_code, 200)
		replied_at = response.data['replied_at']
		self.assertIsNotNone(replied_at)
		self.assertEqual(self.client.post(url).data['replied_at'], replied_at)  # a second click keeps the date
		self.assertEqual(mail.outbox, [])

		self.client.force_authenticate(self.buyer)
		row = self.client.get(reverse('inquiry-list'), {'role': 'buyer'}).data['results'][0]
		self.assertEqual(row['replied_at'], replied_at)

	def test_waiting_counts_received_inquiries_not_yet_replied(self):
		first = self.send_inquiry()
		self.send_inquiry(self.gear, 'equipment')
		self.assertEqual(self.client.get(reverse('inquiry-waiting')).data, {'count': 0})  # the buyer received none

		self.client.force_authenticate(self.seller)
		self.assertEqual(self.client.get(reverse('inquiry-waiting')).data, {'count': 2})
		self.client.post(reverse('inquiry-replied', args=[first.id]))
		self.assertEqual(self.client.get(reverse('inquiry-waiting')).data, {'count': 1})

	def test_anonymous_user_cannot_see_the_waiting_count(self):
		self.assertEqual(self.client.get(reverse('inquiry-waiting')).status_code, 401)

	def test_only_the_seller_can_mark_an_inquiry_replied(self):
		inquiry = self.send_inquiry()
		url = reverse('inquiry-replied', args=[inquiry.id])
		self.assertEqual(self.client.post(url).status_code, 403)  # the buyer

		stranger = Account.objects.create_user(username='stranger', email='s@example.com', password='pass1234')
		self.client.force_authenticate(stranger)
		self.assertEqual(self.client.post(url).status_code, 404)
		inquiry.refresh_from_db()
		self.assertIsNone(inquiry.replied_at)


class ContactPrivacyTests(APITestCase):
	def setUp(self):
		self.seller = Account.objects.create_user(username='seller', email='seller@example.com', password='pass1234')
		self.buyer = Account.objects.create_user(username='buyer', email='buyer@example.com', password='pass1234')
		species = Species.objects.create(name='Ball Pythons')
		self.post = LiveAnimalPost.objects.create(
			account=self.seller, species=species, title='Python', description='d',
			contact_info='{"phone": "0912345678"}',
		)
		EquipmentPost.objects.create(account=self.seller, title='Tank', description='d', contact_info='0912345678')

	def assert_no_contact_details(self, listing):
		self.assertNotIn('contact_info', listing)
		self.assertNotIn('email', listing['seller'])

	def test_anonymous_listing_responses_hide_contact_details(self):
		self.assert_no_contact_details(self.client.get(reverse('live-animal-list')).data['results'][0])
		self.assert_no_contact_details(self.client.get(reverse('live-animal-detail', args=[self.post.id])).data)
		self.assert_no_contact_details(self.client.get(reverse('equipment-list')).data['results'][0])

	def test_other_users_do_not_see_contact_details(self):
		self.client.force_authenticate(self.buyer)
		self.assert_no_contact_details(self.client.get(reverse('live-animal-detail', args=[self.post.id])).data)

	def test_owner_sees_own_contact_details(self):
		self.client.force_authenticate(self.seller)
		response = self.client.get(reverse('live-animal-detail', args=[self.post.id]))
		self.assertEqual(response.data['contact_info'], {'phone': '0912345678'})


def make_image(name='photo.png', size=(10, 10)):
	buffer = io.BytesIO()
	Image.new('RGB', size, 'green').save(buffer, format='PNG')
	return SimpleUploadedFile(name, buffer.getvalue(), content_type='image/png')


def make_phone_photo(name='phone.jpg', size=(20, 10), orientation=None, image_format='JPEG'):
	# Like a phone camera's photo: EXIF with the GPS position it was taken at, a camera model and a comment.
	exif = Image.Exif()
	exif[ExifTags.Base.Model] = 'Pixel 9'
	if orientation:
		exif[ExifTags.Base.Orientation] = orientation
	gps = exif.get_ifd(ExifTags.IFD.GPSInfo)
	gps[ExifTags.GPS.GPSLatitudeRef] = 'N'
	gps[ExifTags.GPS.GPSLatitude] = (25.0, 2.0, 0.0)
	gps[ExifTags.GPS.GPSLongitudeRef] = 'E'
	gps[ExifTags.GPS.GPSLongitude] = (121.0, 33.0, 0.0)
	buffer = io.BytesIO()
	options = {'exif': exif}
	if image_format == 'JPEG':
		options['comment'] = b'home'
	Image.new('RGB', size, 'green').save(buffer, format=image_format, **options)
	content_type = 'image/jpeg' if image_format == 'JPEG' else f'image/{image_format.lower()}'
	return SimpleUploadedFile(name, buffer.getvalue(), content_type=content_type)


class ListingPhotoUploadTests(APITestCase):
	def setUp(self):
		self.media_root = tempfile.mkdtemp()
		self.addCleanup(shutil.rmtree, self.media_root, ignore_errors=True)
		override = override_settings(MEDIA_ROOT=self.media_root)
		override.enable()
		self.addCleanup(override.disable)

		self.seller = Account.objects.create_user(username='seller', email='seller@example.com', password='pass1234')
		self.other = Account.objects.create_user(username='other', email='other@example.com', password='pass1234')
		self.post = LiveAnimalPost.objects.create(
			account=self.seller, species=Species.objects.create(name='Ball Pythons'),
			title='Python', description='d', contact_info='{}',
			image='https://example.com/seeded.jpg', gallery=['https://example.com/seeded.jpg'],
		)
		self.url = reverse('live-animal-photos', args=[self.post.id])

	def upload(self, photos, cover_index=0):
		return self.client.post(self.url, {'photos': photos, 'cover_index': cover_index}, format='multipart')

	def stored_files(self):
		# The photos themselves; each cover also gets a card-sized copy (see thumbnail_files).
		return [path for path in Path(self.media_root).rglob('*') if path.is_file() and not path.name.endswith('.thumb.webp')]

	def thumbnail_files(self):
		return [path for path in Path(self.media_root).rglob('*.thumb.webp')]

	def test_owner_uploads_photos_and_chosen_cover_comes_first(self):
		self.client.force_authenticate(self.seller)
		response = self.upload([make_image('a.png'), make_image('b.png')], cover_index=1)

		self.assertEqual(response.status_code, 200)
		self.post.refresh_from_db()
		self.assertEqual(len(self.post.gallery), 2)
		self.assertEqual(self.post.image, self.post.gallery[0])
		self.assertTrue(self.post.image.startswith('http://testserver/media/listings/liveanimalpost/'))
		self.assertEqual(len(self.stored_files()), 2)

	def test_reupload_replaces_and_deletes_previous_uploads(self):
		self.client.force_authenticate(self.seller)
		self.upload([make_image('a.png'), make_image('b.png')])
		self.upload([make_image('c.png')])

		self.post.refresh_from_db()
		self.assertEqual(len(self.post.gallery), 1)
		self.assertEqual(len(self.stored_files()), 1)

	def test_reupload_deletes_previous_uploads_when_media_lives_on_another_host(self):
		# Production stores photos on S3, so MEDIA_URL is an absolute URL on the bucket's host.
		with override_settings(MEDIA_URL='https://photos.example.com/media/'):
			self.client.force_authenticate(self.seller)
			self.upload([make_image('a.png')])
			self.post.refresh_from_db()
			self.assertTrue(self.post.image.startswith('https://photos.example.com/media/listings/'))

			self.upload([make_image('b.png')])

		self.assertEqual(len(self.stored_files()), 1)

	def test_deleting_a_listing_removes_its_uploaded_photos(self):
		kept = EquipmentPost.objects.create(account=self.seller, title='Tank', description='d', contact_info='')
		self.client.force_authenticate(self.seller)
		self.upload([make_image('a.png'), make_image('b.png')])
		# A different photo: the same one on two unsold listings would be stopped as a repost (post/duplicates.py).
		self.client.post(reverse('equipment-photos', args=[kept.id]), {'photos': [patterned_photo(3)]}, format='multipart')

		with self.captureOnCommitCallbacks(execute=True):
			self.assertEqual(self.client.delete(reverse('live-animal-detail', args=[self.post.id])).status_code, 204)

		self.assertEqual([path.parent.name for path in self.stored_files()], [str(kept.id)])

	def test_deleting_a_listing_in_the_admin_also_removes_its_photos(self):
		self.client.force_authenticate(self.seller)
		self.upload([make_image('a.png')])
		staff = Account.objects.create_superuser(username='photo-staff', email='photo-staff@example.com', password='pass1234')
		self.client.force_login(staff)

		with self.captureOnCommitCallbacks(execute=True):
			response = self.client.post(
				reverse('admin:post_liveanimalpost_delete', args=[self.post.id]), {'post': 'yes'},
			)

		self.assertEqual(response.status_code, 302)
		self.assertFalse(LiveAnimalPost.objects.filter(pk=self.post.id).exists())
		self.assertEqual(self.stored_files(), [])

	def test_equipment_listing_accepts_photos(self):
		tank = EquipmentPost.objects.create(account=self.seller, title='Tank', description='d', contact_info='')
		self.client.force_authenticate(self.seller)
		response = self.client.post(
			reverse('equipment-photos', args=[tank.id]), {'photos': [make_image()]}, format='multipart',
		)

		self.assertEqual(response.status_code, 200)
		self.assertEqual(len(response.data['gallery']), 1)

	def test_non_owner_cannot_upload(self):
		self.client.force_authenticate(self.other)
		self.assertEqual(self.upload([make_image()]).status_code, 403)
		self.assertEqual(self.stored_files(), [])

	def test_anonymous_cannot_upload(self):
		self.assertEqual(self.upload([make_image()]).status_code, 401)

	def test_hobbyist_photo_limit_is_enforced(self):
		self.client.force_authenticate(self.seller)
		response = self.upload([make_image(f'{index}.png') for index in range(4)])

		self.assertEqual(response.status_code, 400)
		self.assertIn('Image limit exceeded', str(response.data))
		self.assertEqual(self.stored_files(), [])

	def test_non_image_file_is_rejected(self):
		self.client.force_authenticate(self.seller)
		response = self.upload([SimpleUploadedFile('notes.png', b'not an image', content_type='image/png')])
		self.assertEqual(response.status_code, 400)

	def test_stored_photos_have_no_location_or_other_metadata(self):
		for image_format in ('JPEG', 'PNG', 'WEBP'):
			with self.subTest(image_format=image_format):
				photo = make_phone_photo(f'phone.{image_format.lower()}', image_format=image_format)
				with Image.open(io.BytesIO(photo.read())) as original:
					self.assertTrue(original.getexif().get_ifd(ExifTags.IFD.GPSInfo))  # the fixture has GPS
				photo.seek(0)
				self.client.force_authenticate(self.seller)
				self.assertEqual(self.upload([photo]).status_code, 200)

				[stored] = self.stored_files()
				data = stored.read_bytes()
				for marker in (b'Exif', b'eXIf', b'Pixel 9', b'home'):
					self.assertNotIn(marker, data)
				with Image.open(stored) as cleaned:
					self.assertEqual(cleaned.format, image_format)
					self.assertEqual(len(cleaned.getexif()), 0)

	def test_rotated_phone_photo_stays_upright(self):
		# Orientation 6 means "rotate 90° clockwise to display": the pixels must be turned before the tag goes.
		self.client.force_authenticate(self.seller)
		self.upload([make_phone_photo(size=(20, 10), orientation=6)])

		[stored] = self.stored_files()
		with Image.open(stored) as cleaned:
			self.assertEqual(cleaned.size, (10, 20))
			self.assertNotIn(ExifTags.Base.Orientation, cleaned.getexif())

	def test_stored_extension_follows_the_image_not_the_file_name(self):
		self.client.force_authenticate(self.seller)
		self.upload([make_image('photo.jpg')])  # really a PNG

		[stored] = self.stored_files()
		self.assertEqual(stored.suffix, '.png')

	def test_photo_that_cannot_be_decoded_is_rejected_and_nothing_is_stored(self):
		# The header is intact, so it passes the upload check; the pixel data stops halfway.
		buffer = io.BytesIO()
		Image.effect_noise((200, 200), 64).convert('RGB').save(buffer, format='JPEG')
		data = buffer.getvalue()
		truncated = SimpleUploadedFile('broken.jpg', data[:len(data) // 2], content_type='image/jpeg')
		self.client.force_authenticate(self.seller)
		response = self.upload([make_image('good.png'), truncated])

		self.assertEqual(response.status_code, 400)
		self.assertIn('could not be read', str(response.data))
		self.assertEqual(self.stored_files(), [])

	def test_photo_with_too_many_pixels_is_rejected(self):
		self.client.force_authenticate(self.seller)
		with mock.patch('post.serializer.MAX_PHOTO_PIXELS', 99):
			response = self.upload([make_image(size=(10, 10))])

		self.assertEqual(response.status_code, 400)
		self.assertIn('megapixels', str(response.data))
		self.assertEqual(self.stored_files(), [])

	def test_out_of_range_cover_index_is_rejected(self):
		self.client.force_authenticate(self.seller)
		self.assertEqual(self.upload([make_image()], cover_index=3).status_code, 400)

	def test_three_photos_with_cover_in_gallery_fit_hobbyist_limit(self):
		self.client.force_authenticate(self.seller)
		self.assertEqual(self.upload([make_image(f'{index}.png') for index in range(3)]).status_code, 200)

	# --- `order`: keep, reorder and remove existing photos without re-uploading them -------------

	def set_order(self, order, photos=(), listing_url=None):
		return self.client.post(listing_url or self.url, {'photos': list(photos), 'order': json.dumps(order)}, format='multipart')

	def upload_three(self):
		self.client.force_authenticate(self.seller)
		self.upload([make_image(f'{name}.png') for name in 'abc'])
		self.post.refresh_from_db()
		return list(self.post.gallery)

	def test_order_reorders_and_removes_existing_photos(self):
		first, second, third = self.upload_three()
		response = self.set_order([third, first])

		self.assertEqual(response.status_code, 200, response.data)
		self.post.refresh_from_db()
		self.assertEqual(self.post.gallery, [third, first])
		self.assertEqual(self.post.image, third)
		self.assertEqual(len(self.stored_files()), 2)  # the removed upload is deleted from storage

	def test_order_mixes_kept_and_new_photos(self):
		first, _, _ = self.upload_three()
		response = self.set_order(['new:0', first], photos=[make_image('d.png')])

		self.assertEqual(response.status_code, 200, response.data)
		self.post.refresh_from_db()
		self.assertEqual(len(self.post.gallery), 2)
		self.assertEqual(self.post.gallery[1], first)
		self.assertNotIn(self.post.gallery[0], [first])
		self.assertEqual(len(self.stored_files()), 2)

	def test_order_keeps_seeded_external_photos(self):
		self.client.force_authenticate(self.seller)
		response = self.set_order(['new:0', 'https://example.com/seeded.jpg'], photos=[make_image()])

		self.assertEqual(response.status_code, 200, response.data)
		self.post.refresh_from_db()
		self.assertEqual(self.post.gallery[1], 'https://example.com/seeded.jpg')

	def test_order_cannot_point_the_listing_at_someone_elses_url(self):
		before = self.upload_three()
		response = self.set_order(['https://evil.example.com/x.jpg'])

		self.assertEqual(response.status_code, 400)
		self.assertIn('order', response.data)
		self.post.refresh_from_db()
		self.assertEqual(self.post.gallery, before)

	def test_order_must_use_each_upload_and_photo_exactly_once(self):
		first, _, _ = self.upload_three()
		self.assertEqual(self.set_order(['new:0'], photos=[make_image('d.png'), make_image('e.png')]).status_code, 400)
		self.assertEqual(self.set_order(['new:1'], photos=[make_image('d.png')]).status_code, 400)
		self.assertEqual(self.set_order([first, first]).status_code, 400)
		self.assertEqual(self.set_order(['new:x'], photos=[make_image('d.png')]).status_code, 400)
		self.assertEqual(len(self.stored_files()), 3)  # nothing new was stored

	def test_order_total_counts_toward_the_photo_limit(self):
		kept = self.upload_three()
		response = self.set_order([*kept, 'new:0'], photos=[make_image('d.png')])

		self.assertEqual(response.status_code, 400)
		self.assertIn('Image limit exceeded', str(response.data))

	def test_empty_order_removes_every_photo(self):
		self.upload_three()
		response = self.set_order([])

		self.assertEqual(response.status_code, 200, response.data)
		self.post.refresh_from_db()
		self.assertEqual((self.post.image, self.post.gallery, self.post.thumbnail), ('', [], ''))
		self.assertEqual(self.stored_files(), [])
		self.assertEqual(self.thumbnail_files(), [])

	def test_order_must_be_a_json_list(self):
		self.client.force_authenticate(self.seller)
		response = self.client.post(self.url, {'order': 'not json'}, format='multipart')
		self.assertEqual(response.status_code, 400)

	def test_non_owner_cannot_reorder(self):
		kept = self.upload_three()
		self.client.force_authenticate(self.other)
		self.assertEqual(self.set_order(list(reversed(kept))).status_code, 403)

	def test_cover_gets_a_small_copy_for_cards_and_the_original_is_kept(self):
		self.client.force_authenticate(self.seller)
		response = self.upload([make_image('big.png', size=(2000, 1000)), make_image('b.png')])

		self.assertEqual(response.status_code, 200)
		self.post.refresh_from_db()
		self.assertEqual(response.data['thumbnail'], self.post.thumbnail)
		self.assertTrue(self.post.thumbnail.startswith('http://testserver/media/listings/liveanimalpost/'))
		self.assertTrue(self.post.thumbnail.endswith('.thumb.webp'))
		[thumbnail] = self.thumbnail_files()
		with Image.open(thumbnail) as small:
			self.assertEqual((small.format, small.size), ('WEBP', (640, 320)))
		cover = Path(self.media_root) / self.post.image.split('/media/', 1)[1]
		with Image.open(cover) as original:
			self.assertEqual(original.size, (2000, 1000))

	def test_new_cover_replaces_the_cards_copy(self):
		first, second, third = self.upload_three()
		old_thumbnail = self.post.thumbnail
		self.assertEqual(self.set_order([second, first]).status_code, 200)

		self.post.refresh_from_db()
		self.assertNotEqual(self.post.thumbnail, old_thumbnail)
		self.assertEqual(self.post.thumbnail, second.rsplit('.', 1)[0] + '.thumb.webp')
		self.assertEqual(len(self.thumbnail_files()), 1)  # the old cover's copy is deleted

	def test_hot_linked_cover_has_no_copy(self):
		self.client.force_authenticate(self.seller)
		self.set_order(['new:0', 'https://example.com/seeded.jpg'], photos=[make_image()])
		self.post.refresh_from_db()
		self.assertEqual(len(self.thumbnail_files()), 1)
		self.assertEqual(self.set_order(list(reversed(self.post.gallery))).status_code, 200)

		self.post.refresh_from_db()
		self.assertEqual(self.post.thumbnail, '')
		self.assertEqual(self.thumbnail_files(), [])

	def test_deleting_a_listing_also_removes_the_cards_copy(self):
		self.upload_three()
		with self.captureOnCommitCallbacks(execute=True):
			self.client.delete(reverse('live-animal-detail', args=[self.post.id]))
		self.assertEqual(self.thumbnail_files(), [])

	def test_make_thumbnails_command_fills_in_listings_from_before_thumbnails(self):
		self.upload_three()
		self.post.refresh_from_db()
		made = self.post.thumbnail
		for path in self.thumbnail_files():
			path.unlink()
		LiveAnimalPost.objects.filter(pk=self.post.pk).update(thumbnail='')
		hot_linked = EquipmentPost.objects.create(
			account=self.seller, title='Tank', description='d', contact_info='', image='https://example.com/tank.jpg',
		)

		out = io.StringIO()
		call_command('make_thumbnails', stdout=out)
		call_command('make_thumbnails', stdout=io.StringIO())  # a second run has nothing left to do

		self.post.refresh_from_db()
		hot_linked.refresh_from_db()
		self.assertEqual(self.post.thumbnail, made)
		self.assertEqual(len(self.thumbnail_files()), 1)
		self.assertEqual(hot_linked.thumbnail, '')
		self.assertIn('Made 1 thumbnail(s); 0 failed.', out.getvalue())


class CompactListTests(APITestCase):
	"""Lists of listings only feed the cards, so they leave out what only the listing page shows."""

	def setUp(self):
		self.seller = Account.objects.create_user(username='seller', email='seller@example.com', password='pass1234')
		self.post = LiveAnimalPost.objects.create(
			account=self.seller, species=Species.objects.create(name='Ball Pythons'), title='Python',
			description='A long description', guide_notes='Feeds weekly', contact_info='{}',
			image='https://example.com/a.jpg', gallery=['https://example.com/a.jpg', 'https://example.com/b.jpg'],
		)

	def test_lists_leave_out_long_text_and_the_photo_list(self):
		self.client.force_authenticate(self.seller)
		urls = [
			reverse('live-animal-list'),
			reverse('live-animal-mine'),
			reverse('equipment-list'),
		]
		for url in urls:
			for item in self.client.get(url).data['results']:
				with self.subTest(url=url):
					self.assertNotIn('description', item)
					self.assertNotIn('gallery', item)
					self.assertNotIn('guide_notes', item)
					self.assertIn('thumbnail', item)
		item = self.client.get(reverse('live-animal-list')).data['results'][0]
		self.assertEqual((item['title'], item['image']), ('Python', 'https://example.com/a.jpg'))

	def test_listing_page_still_gets_everything(self):
		data = self.client.get(reverse('live-animal-detail', args=[self.post.id])).data
		self.assertEqual(data['description'], 'A long description')
		self.assertEqual(data['guide_notes'], 'Feeds weekly')
		self.assertEqual(len(data['gallery']), 2)

	def test_responses_are_compressed_for_clients_that_accept_it(self):
		response = self.client.get(reverse('live-animal-list'), HTTP_ACCEPT_ENCODING='gzip')
		self.assertEqual(response['Content-Encoding'], 'gzip')

class FavoritesTests(APITestCase):
	def setUp(self):
		self.seller = Account.objects.create_user(username='fav-seller', email='seller@example.com', password='pass1234')
		self.buyer = Account.objects.create_user(username='fav-buyer', email='buyer@example.com', password='pass1234')
		self.other = Account.objects.create_user(username='fav-other', email='other@example.com', password='pass1234')
		LiveAnimalPost.objects.all().delete()  # ignore the sample listings from migration 0006
		self.post = LiveAnimalPost.objects.create(
			account=self.seller, species=Species.objects.create(name='Fav Pythons'),
			title='Banana Python', description='d', contact_info='{}', price=10000,
		)
		self.url = reverse('live-animal-favorite', args=[self.post.id])

	def detail(self, user):
		self.client.force_authenticate(user)
		return self.client.get(reverse('live-animal-detail', args=[self.post.id])).data

	def test_anonymous_users_cannot_save_listings(self):
		self.assertEqual(self.client.post(self.url).status_code, 401)
		self.assertFalse(self.client.get(reverse('live-animal-detail', args=[self.post.id])).data['is_favorite'])

	def test_saving_and_unsaving_a_listing(self):
		self.client.force_authenticate(self.buyer)
		self.assertEqual(self.client.post(self.url).data, {'is_favorite': True})
		self.assertEqual(self.client.post(self.url).status_code, 200)  # saving twice is harmless
		self.assertEqual(Favorite.objects.count(), 1)
		self.assertTrue(self.detail(self.buyer)['is_favorite'])
		self.assertFalse(self.detail(self.other)['is_favorite'])  # per viewer

		self.client.force_authenticate(self.buyer)
		saved = self.client.get(reverse('live-animal-favorites')).data
		self.assertEqual([item['title'] for item in saved['results']], ['Banana Python'])
		self.assertTrue(saved['results'][0]['is_favorite'])

		self.assertEqual(self.client.delete(self.url).data, {'is_favorite': False})
		self.assertEqual(self.client.get(reverse('live-animal-favorites')).data['count'], 0)

	def test_equipment_can_be_saved_too(self):
		tank = EquipmentPost.objects.create(account=self.seller, title='Tank', description='d', contact_info='')
		self.client.force_authenticate(self.buyer)
		self.assertEqual(self.client.post(reverse('equipment-favorite', args=[tank.id])).status_code, 200)
		self.assertEqual(self.client.get(reverse('equipment-favorites')).data['count'], 1)

	def test_price_drop_alerts_each_saver_on_the_site_without_email(self):
		for user in (self.buyer, self.other, self.seller):  # the owner saving their own listing isn't alerted
			Favorite.objects.create(account=user, live_animal_post=self.post)
		self.client.force_authenticate(self.seller)
		with self.captureOnCommitCallbacks(execute=True):
			response = self.client.patch(reverse('live-animal-detail', args=[self.post.id]), {'price': 8000}, format='json')

		self.assertEqual(response.status_code, 200)
		alerts = Alert.objects.order_by('account__username')
		self.assertEqual([alert.account for alert in alerts], sorted([self.buyer, self.other], key=lambda account: account.username))
		self.assertIn('8,000', alerts[0].text['en']['body'])
		self.assertIn('10,000', alerts[0].text['en']['body'])
		self.assertEqual(alerts[0].link, f'/posts/{self.post.id}')
		self.assertEqual(mail.outbox, [])  # only a summary of unread alerts is ever emailed

	def test_price_drop_alerts_savers_who_have_not_confirmed_their_email_too(self):
		# Alerts stay on the site, so an unconfirmed address can't be used to mail a stranger.
		Account.objects.filter(pk=self.other.pk).update(email_verified=False)
		for user in (self.buyer, self.other):
			Favorite.objects.create(account=user, live_animal_post=self.post)
		self.client.force_authenticate(self.seller)
		with self.captureOnCommitCallbacks(execute=True):
			self.client.patch(reverse('live-animal-detail', args=[self.post.id]), {'price': 8000}, format='json')

		self.assertEqual(Alert.objects.count(), 2)

	@override_settings(CACHES={'default': {'BACKEND': 'django.core.cache.backends.locmem.LocMemCache'}})
	def test_repeated_price_drops_alert_savers_once_a_day(self):
		Favorite.objects.create(account=self.buyer, live_animal_post=self.post)
		self.client.force_authenticate(self.seller)
		url = reverse('live-animal-detail', args=[self.post.id])
		with self.captureOnCommitCallbacks(execute=True):
			for price in (9000, 8000, 7000):
				self.client.patch(url, {'price': price}, format='json')
		self.assertEqual(Alert.objects.count(), 1)

	def test_price_rise_or_other_edits_send_nothing(self):
		Favorite.objects.create(account=self.buyer, live_animal_post=self.post)
		self.client.force_authenticate(self.seller)
		url = reverse('live-animal-detail', args=[self.post.id])
		with self.captureOnCommitCallbacks(execute=True):
			self.client.patch(url, {'price': 12000}, format='json')
			self.client.patch(url, {'title': 'Banana Ball Python'}, format='json')
		self.assertFalse(Alert.objects.exists())


class ListingStatusTests(APITestCase):
	def setUp(self):
		self.seller = Account.objects.create_user(username='status-seller', email='s@example.com', password='pass1234')
		self.buyer = Account.objects.create_user(username='status-buyer', email='b@example.com', password='pass1234')
		species = Species.objects.create(name='Status Pythons')
		LiveAnimalPost.objects.all().delete()  # ignore the sample listings from migration 0006

		def make(title, status):
			return LiveAnimalPost.objects.create(
				account=self.seller, species=species, title=title, description='d', contact_info='{}', status=status,
			)

		self.available = make('Available One', 'available')
		self.reserved = make('Reserved One', 'reserved')
		self.sold = make('Sold One', 'sold')

	def titles(self, **params):
		return sorted(item['title'] for item in self.client.get(reverse('live-animal-list'), params).data['results'])

	def test_marketplace_hides_sold_listings_unless_asked(self):
		self.assertEqual(self.titles(), ['Available One', 'Reserved One'])
		self.assertEqual(self.titles(status='sold'), ['Sold One'])
		self.assertEqual(self.titles(status='available,reserved,sold'), ['Available One', 'Reserved One', 'Sold One'])

	def test_sold_listing_keeps_its_page(self):
		response = self.client.get(reverse('live-animal-detail', args=[self.sold.id]))
		self.assertEqual(response.status_code, 200)
		self.assertEqual(response.data['status'], 'sold')

	def test_seller_still_sees_sold_listings_in_mine(self):
		self.client.force_authenticate(self.seller)
		titles = [item['title'] for item in self.client.get(reverse('live-animal-mine')).data['results']]
		self.assertIn('Sold One', titles)

	def test_owner_can_mark_a_listing_sold_but_others_cannot(self):
		url = reverse('live-animal-detail', args=[self.available.id])
		self.client.force_authenticate(self.buyer)
		self.assertEqual(self.client.patch(url, {'status': 'sold'}, format='json').status_code, 403)
		self.client.force_authenticate(self.seller)
		self.assertEqual(self.client.patch(url, {'status': 'nonsense'}, format='json').status_code, 400)
		self.assertEqual(self.client.patch(url, {'status': 'sold'}, format='json').status_code, 200)
		self.available.refresh_from_db()
		self.assertEqual(self.available.status, 'sold')

	def test_listing_with_a_running_auction_cannot_be_marked_reserved_or_sold(self):
		from datetime import timedelta
		from decimal import Decimal
		from django.utils import timezone
		from auction.models import Auction

		auction = Auction.objects.create(
			seller=self.seller, live_animal_post=self.available, starting_price=Decimal('1000'),
			min_increment=Decimal('100'), deposit_amount=Decimal('100'), currency='TWD',
			starts_at=timezone.now() - timedelta(minutes=1), ends_at=timezone.now() + timedelta(days=1),
		)
		url = reverse('live-animal-detail', args=[self.available.id])
		self.client.force_authenticate(self.seller)
		for status in ('reserved', 'sold'):
			response = self.client.patch(url, {'status': status}, format='json')
			self.assertEqual(response.status_code, 400)
			self.assertIn('status', response.data)
		self.assertEqual(self.client.patch(url, {'title': 'Renamed'}, format='json').status_code, 200)

		Auction.objects.filter(pk=auction.pk).update(status=Auction.Status.ENDED)
		self.assertEqual(self.client.patch(url, {'status': 'sold'}, format='json').status_code, 200)

	def test_buyers_cannot_contact_about_a_sold_listing(self):
		self.client.force_authenticate(self.buyer)
		response = self.client.post(reverse('live-animal-contact', args=[self.sold.id]))
		self.assertEqual(response.status_code, 400)
		self.assertEqual(response.data['detail'], 'This listing has been sold.')
		self.assertIn(self.client.post(reverse('live-animal-contact', args=[self.reserved.id])).status_code, (200, 201))

	def test_equipment_list_hides_sold_too(self):
		EquipmentPost.objects.create(account=self.seller, title='Sold Tank', description='d', contact_info='', status='sold')
		EquipmentPost.objects.create(account=self.seller, title='Open Tank', description='d', contact_info='')
		titles = [item['title'] for item in self.client.get(reverse('equipment-list')).data['results']]
		self.assertIn('Open Tank', titles)
		self.assertNotIn('Sold Tank', titles)


class ReportModerationTests(APITestCase):
	def setUp(self):
		self.seller = Account.objects.create_user(username='mod-seller', email='seller@example.com', password='pass1234')
		self.reporters = [
			Account.objects.create_user(username=f'reporter{index}', email=f'r{index}@example.com', password='pass1234')
			for index in range(3)
		]
		self.staff = Account.objects.create_superuser(username='staff', email='staff@example.com', password='pass1234')
		LiveAnimalPost.objects.all().delete()  # ignore the sample listings from migration 0006
		self.post = LiveAnimalPost.objects.create(
			account=self.seller, species=Species.objects.create(name='Mod Pythons'),
			title='Suspicious Python', description='d', contact_info='{}',
		)
		self.detail_url = reverse('live-animal-detail', args=[self.post.id])

	def report(self, user):
		self.client.force_authenticate(user)
		return self.client.post(reverse('live-animal-report', args=[self.post.id]))

	def listed_titles(self):
		return [item['title'] for item in self.client.get(reverse('live-animal-list')).data['results']]

	def test_hidden_listing_is_only_visible_to_its_owner_and_staff(self):
		LiveAnimalPost.objects.filter(pk=self.post.pk).update(is_hidden=True)
		self.assertEqual(self.listed_titles(), [])  # anonymous
		self.assertEqual(self.client.get(self.detail_url).status_code, 404)
		self.client.force_authenticate(self.reporters[0])
		self.assertEqual(self.client.get(self.detail_url).status_code, 404)
		self.client.force_authenticate(self.seller)
		self.assertTrue(self.client.get(self.detail_url).data['is_hidden'])
		self.assertEqual(self.client.get(reverse('live-animal-mine')).data['count'], 1)
		self.client.force_authenticate(self.staff)
		self.assertEqual(self.client.get(self.detail_url).status_code, 200)

	def test_reports_only_queue_for_review_by_default(self):
		for reporter in self.reporters:
			self.report(reporter)
		self.post.refresh_from_db()
		self.assertFalse(self.post.is_hidden)
		self.assertEqual(Report.objects.filter(status=Report.Status.PENDING).count(), 3)

	@override_settings(REPORT_AUTO_HIDE_THRESHOLD=2, ADMINS=[('Staff', 'staff@example.com')])
	def test_listing_hides_itself_after_enough_different_reporters(self):
		with self.captureOnCommitCallbacks(execute=True):
			self.report(self.reporters[0])
			self.report(self.reporters[0])  # the same account twice still counts once
		self.post.refresh_from_db()
		self.assertFalse(self.post.is_hidden)

		with self.captureOnCommitCallbacks(execute=True):
			self.report(self.reporters[1])
		self.post.refresh_from_db()
		self.assertTrue(self.post.is_hidden)
		self.assertEqual(len(mail.outbox), 1)
		self.assertIn('Suspicious Python', mail.outbox[0].subject)

	def admin_action(self, action, reports):
		self.client.force_login(self.staff)
		return self.client.post(reverse('admin:post_report_changelist'), {
			'action': action, '_selected_action': [report.pk for report in reports],
		})

	def test_staff_can_hide_and_resolve_or_dismiss_from_the_admin(self):
		self.report(self.reporters[0])
		self.report(self.reporters[1])
		reports = list(Report.objects.all())

		self.assertEqual(self.admin_action('hide_and_resolve', reports[:1]).status_code, 302)
		self.post.refresh_from_db()
		self.assertTrue(self.post.is_hidden)
		resolved = Report.objects.get(pk=reports[0].pk)
		self.assertEqual((resolved.status, resolved.reviewed_by), (Report.Status.RESOLVED, self.staff))
		self.assertIsNotNone(resolved.reviewed_at)

		self.admin_action('dismiss', reports[1:])
		self.post.refresh_from_db()
		self.assertFalse(self.post.is_hidden)
		self.assertEqual(Report.objects.get(pk=reports[1].pk).status, Report.Status.DISMISSED)
		self.assertEqual(Report.objects.get(pk=reports[0].pk).status, Report.Status.RESOLVED)  # closed reports stay closed

	def test_admin_lists_listings_with_their_pending_reports(self):
		self.report(self.reporters[0])
		self.client.force_login(self.staff)
		response = self.client.get(reverse('admin:post_liveanimalpost_changelist'))
		self.assertEqual(response.status_code, 200)
		self.assertContains(response, 'Suspicious Python')


class SavedSearchTests(APITestCase):
	def setUp(self):
		from datetime import timedelta
		from django.utils import timezone
		self.timedelta, self.timezone = timedelta, timezone
		self.user = Account.objects.create_user(username='searcher', email='searcher@example.com', password='pass1234')
		self.seller = Account.objects.create_user(username='breeder', email='breeder@example.com', password='pass1234')
		self.pythons = Species.objects.create(name='Search Pythons')
		self.geckos = Species.objects.create(name='Search Geckos')
		LiveAnimalPost.objects.all().delete()  # ignore the sample listings from migration 0006
		self.url = reverse('saved-search-list')

	def save(self, query, **fields):
		self.client.force_authenticate(self.user)
		return self.client.post(self.url, {'query': query, **fields}, format='json')

	def listing(self, title, species, account=None, **fields):
		return LiveAnimalPost.objects.create(
			account=account or self.seller, species=species, title=title, description='d', contact_info='{}', **fields,
		)

	def test_saving_needs_an_account(self):
		self.assertEqual(self.client.post(self.url, {'query': 'search=pied'}, format='json').status_code, 401)

	def test_query_is_checked_and_stored_in_a_stable_form(self):
		response = self.save('sex=1.0&search=pied&page=3&price_max=9000')
		self.assertEqual(response.status_code, 201, response.data)
		self.assertEqual(response.data['query'], 'price_max=9000&search=pied&sex=1.0')  # sorted, page dropped
		self.assertEqual(response.data['name'], 'pied')  # defaults to the search text

	def test_unknown_or_invalid_filters_are_rejected(self):
		self.assertEqual(self.save('colour=red').status_code, 400)
		self.assertEqual(self.save('price_min=cheap').status_code, 400)

	@override_settings(SAVED_SEARCH_LIMIT=2)
	def test_saved_searches_are_capped_per_account(self):
		self.save('search=a')
		self.save('search=b')
		response = self.save('search=c')
		self.assertEqual(response.status_code, 400)
		self.assertIn('2', str(response.data))

	def test_users_only_see_and_delete_their_own(self):
		saved = self.save('search=pied', name='Pied males').data
		self.client.force_authenticate(self.seller)
		self.assertEqual(self.client.get(self.url).data['count'], 0)
		self.assertEqual(self.client.delete(reverse('saved-search-detail', args=[saved['id']])).status_code, 404)
		self.client.force_authenticate(self.user)
		self.assertEqual(self.client.delete(reverse('saved-search-detail', args=[saved['id']])).status_code, 204)

	def test_owner_can_rename_a_saved_search_or_change_its_filters(self):
		saved = self.save('search=pied', name='Pied males').data
		detail = reverse('saved-search-detail', args=[saved['id']])
		response = self.client.patch(detail, {'query': 'search=pied&sex=1.0&page=2'}, format='json')
		self.assertEqual(response.status_code, 200, response.data)
		self.assertEqual(response.data['query'], 'search=pied&sex=1.0')  # checked and normalized as on create
		self.assertEqual(response.data['name'], 'Pied males')  # a filters-only edit keeps the name
		response = self.client.patch(detail, {'name': 'Pied boys'}, format='json')
		self.assertEqual(response.data['name'], 'Pied boys')
		response = self.client.patch(detail, {'name': ''}, format='json')
		self.assertEqual(response.data['name'], 'pied')  # a blank name falls back to the search text
		self.assertEqual(self.client.patch(detail, {'query': 'colour=red'}, format='json').status_code, 400)

	@override_settings(SAVED_SEARCH_LIMIT=1)
	def test_editing_at_the_limit_is_allowed(self):
		saved = self.save('search=pied').data
		response = self.client.patch(reverse('saved-search-detail', args=[saved['id']]), {'query': 'search=clown'}, format='json')
		self.assertEqual(response.status_code, 200, response.data)

	def test_only_the_owner_can_edit_a_saved_search(self):
		saved = self.save('search=pied', name='Pied males').data
		self.client.force_authenticate(self.seller)
		response = self.client.patch(reverse('saved-search-detail', args=[saved['id']]), {'name': 'Mine now'}, format='json')
		self.assertEqual(response.status_code, 404)

	@override_settings(FRONTEND_URL='https://reptiles.example')
	def test_alerts_cover_only_new_matches_once(self):
		self.listing('Old Pied Python', self.pythons)  # posted before the search was saved
		saved = SavedSearch.objects.get(pk=self.save('search=pied&species_name=search pythons').data['id'])
		SavedSearch.objects.filter(pk=saved.pk).update(last_alerted_at=self.timezone.now() - self.timedelta(seconds=1))
		LiveAnimalPost.objects.filter(title='Old Pied Python').update(created_at=self.timezone.now() - self.timedelta(days=1))

		match = self.listing('New Pied Python', self.pythons, price=8000)
		self.listing('New Pied Gecko', self.geckos)  # wrong species
		self.listing('New Normal Python', self.pythons)  # no "pied"
		self.listing('My Own Pied Python', self.pythons, account=self.user)  # the user's own

		from django.core.management import call_command
		call_command('send_search_alerts', stdout=io.StringIO())
		self.assertEqual(mail.outbox, [])  # an alert on the site, not an email
		alert = Alert.objects.get()
		body = alert.text['en']['body']
		self.assertEqual((alert.account, alert.link), (self.user, f'/marketplace?saved={saved.pk}'))
		self.assertIn('New Pied Python', body)
		self.assertIn(f'https://reptiles.example/posts/{match.id}', body)
		for other in ('Old Pied Python', 'New Pied Gecko', 'New Normal Python', 'My Own Pied Python'):
			self.assertNotIn(other, body)

		call_command('send_search_alerts', stdout=io.StringIO())
		self.assertEqual(Alert.objects.count(), 1)  # nothing new since the last alert

	def test_alerts_leave_out_hidden_and_sold_listings(self):
		saved = SavedSearch.objects.get(pk=self.save('search=pied').data['id'])
		SavedSearch.objects.filter(pk=saved.pk).update(last_alerted_at=self.timezone.now() - self.timedelta(seconds=1))
		self.listing('Hidden Pied Python', self.pythons, is_hidden=True)
		self.listing('Sold Pied Python', self.pythons, status='sold')

		from django.core.management import call_command
		call_command('send_search_alerts', stdout=io.StringIO())
		self.assertFalse(Alert.objects.exists())

	def test_equipment_searches_take_equipment_filters_only(self):
		response = self.save('category=heating&condition=2&search=lamp', listing_type='equipment')
		self.assertEqual(response.status_code, 201, response.data)
		self.assertEqual((response.data['listing_type'], response.data['name']), ('equipment', 'lamp'))
		self.assertEqual(self.save('sex=1.0', listing_type='equipment').status_code, 400)
		self.assertEqual(self.save('category=heating').status_code, 400)  # an animal search, the default
		self.assertEqual(self.save('search=lamp', listing_type='furniture').status_code, 400)

		detail = reverse('saved-search-detail', args=[response.data['id']])
		# Switching only the type would leave filters the other half of the marketplace doesn't have.
		self.assertEqual(self.client.patch(detail, {'listing_type': 'live_animal'}, format='json').status_code, 400)
		changed = self.client.patch(detail, {'listing_type': 'live_animal', 'query': 'sex=1.0'}, format='json')
		self.assertEqual((changed.status_code, changed.data['listing_type']), (200, 'live_animal'))

	@override_settings(FRONTEND_URL='https://reptiles.example')
	def test_equipment_searches_alert_to_new_equipment(self):
		EquipmentPost.objects.all().delete()
		saved = SavedSearch.objects.get(pk=self.save('category=heating&search=lamp', listing_type='equipment').data['id'])
		SavedSearch.objects.filter(pk=saved.pk).update(last_alerted_at=self.timezone.now() - self.timedelta(seconds=1))

		def gear(title, account=None, **fields):
			return EquipmentPost.objects.create(
				account=account or self.seller, title=title, description='d', contact_info='{}', **{'category': 'heating', **fields},
			)
		match = gear('Basking lamp', price=500)
		gear('Lamp shelf', category='enclosure')
		gear('Hidden lamp', is_hidden=True)
		gear('Sold lamp', status='sold')
		gear('My own lamp', account=self.user)
		self.listing('Python with a lamp', self.pythons)

		from django.core.management import call_command
		call_command('send_search_alerts', stdout=io.StringIO())
		alert = Alert.objects.get()
		body = alert.text['en']['body']
		self.assertEqual((alert.account, alert.link), (self.user, f'/marketplace?saved={saved.pk}'))
		self.assertIn(f'https://reptiles.example/equipment/{match.id}', body)
		for other in ('Lamp shelf', 'Hidden lamp', 'Sold lamp', 'My own lamp', 'Python with a lamp'):
			self.assertNotIn(other, body)


@override_settings(ADMINS=[('Staff', 'staff@example.com')], FRONTEND_URL='https://reptiles.example')
class SpeciesReviewTests(APITestCase):
	def setUp(self):
		from . import species as species_catalog
		self.catalog = species_catalog
		self.seller = Account.objects.create_user(username='skink-seller', email='seller@example.com', password='pass1234')
		self.other_seller = Account.objects.create_user(username='skink-seller2', email='seller2@example.com', password='pass1234')
		self.staff = Account.objects.create_superuser(username='species-staff', email='staff@example.com', password='pass1234')
		LiveAnimalPost.objects.all().delete()  # ignore the sample listings from migration 0006
		self.pythons = Species.objects.create(name='Review Pythons')
		SpeciesAlias.objects.create(species=self.pythons, name='審核球蟒')

	def create(self, account=None, **fields):
		self.client.force_authenticate(account or self.seller)
		payload = {
			'title': 'Skink', 'description': 'd', 'price': '3000.00', 'location': 'TPE', 'contact_info': {},
			'sex': 'unsexed', 'life_stage': 'adult', 'shipping_methods': ['localPickup'],
		}
		payload.update(fields)
		with self.captureOnCommitCallbacks(execute=True):
			return self.client.post(reverse('live-animal-list'), payload, format='json')

	def public_titles(self, **params):
		self.client.force_authenticate(None)
		return [item['title'] for item in self.client.get(reverse('live-animal-list'), params).data['results']]

	def test_typed_name_of_a_listed_species_or_alias_publishes_right_away(self):
		for index, typed in enumerate(('review-pythons', '  REVIEW PYTHONS ', '審核球蟒')):
			# Distinct titles: the same title, species and price again would be stopped as a repost.
			response = self.create(requested_species=typed, title=f'Typed {index}')
			self.assertEqual(response.status_code, 201, response.data)
			self.assertEqual(response.data['species'], self.pythons.id)
			self.assertIsNone(response.data['species_review'])
		self.assertFalse(SpeciesRequest.objects.exists())
		self.assertEqual(len(self.public_titles()), 3)

	def test_unknown_species_is_saved_for_review_and_kept_off_the_marketplace(self):
		response = self.create(requested_species='Mystery Skink')
		self.assertEqual(response.status_code, 201, response.data)
		self.assertIsNone(response.data['species'])
		self.assertIsNone(response.data['species_name'])
		self.assertEqual(response.data['species_review'], {'name': 'Mystery Skink', 'status': 'pending', 'note': ''})
		self.assertEqual(len(mail.outbox), 1)  # staff are told there's something to review
		self.assertIn('Mystery Skink', mail.outbox[0].subject)

		detail_url = reverse('live-animal-detail', args=[response.data['id']])
		self.assertEqual(self.public_titles(), [])
		self.assertEqual(self.client.get(detail_url).status_code, 404)
		self.client.force_authenticate(self.other_seller)
		self.assertEqual(self.client.get(detail_url).status_code, 404)
		self.client.force_authenticate(self.seller)
		self.assertEqual(self.client.get(detail_url).status_code, 200)
		self.assertEqual(self.client.get(reverse('live-animal-mine')).data['count'], 1)

	def test_listings_asking_for_the_same_name_share_one_request(self):
		self.create(requested_species='Mystery Skink')
		self.create(self.other_seller, requested_species='mystery-skink')
		self.assertEqual(SpeciesRequest.objects.count(), 1)
		self.assertEqual(SpeciesRequest.objects.get().listings.count(), 2)
		self.assertEqual(len(mail.outbox), 1)

	def test_a_listing_needs_a_species(self):
		response = self.create()
		self.assertEqual(response.status_code, 400)
		self.assertIn('species', response.data)
		self.assertEqual(self.create(species=self.pythons.id, requested_species='Other').status_code, 400)

	def test_mapping_to_an_existing_species_publishes_the_listings_and_remembers_the_name(self):
		first = self.create(requested_species='Review Royal').data
		second = self.create(self.other_seller, requested_species='review royal', title='Second').data
		mail.outbox.clear()
		with self.captureOnCommitCallbacks(execute=True):
			self.catalog.approve(SpeciesRequest.objects.get(), self.pythons, self.staff)

		self.assertEqual(sorted(self.public_titles(species_name='Review Pythons')), ['Second', 'Skink'])
		for listing in (first, second):
			post = LiveAnimalPost.objects.get(pk=listing['id'])
			self.assertEqual((post.species, post.species_request), (self.pythons, None))
		self.assertEqual(mail.outbox, [])
		alerts = {alert.account: alert for alert in Alert.objects.all()}
		self.assertEqual(set(alerts), {self.seller, self.other_seller})
		self.assertEqual(alerts[self.seller].link, f'/posts/{first["id"]}')

		# The name is now an alias: the next seller who types it skips the review, and search finds it.
		self.assertTrue(SpeciesAlias.objects.filter(name='Review Royal', species=self.pythons).exists())
		self.assertEqual(self.create(requested_species='REVIEW ROYAL', title='Third').data['species'], self.pythons.id)
		self.assertEqual(len(self.public_titles(search='royal')), 3)

	def test_staff_can_add_a_requested_name_as_a_new_species_in_the_admin(self):
		listing = self.create(requested_species='mystery skink').data
		species_request = SpeciesRequest.objects.get()
		self.client.force_login(self.staff)
		response = self.client.post(
			reverse('admin:post_speciesrequest_change', args=[species_request.id]),
			{'decision': 'create', 'new_species_name': 'Mystery Skinks', 'species': '', 'staff_note': ''},
		)
		self.assertEqual(response.status_code, 302)
		species = Species.objects.get(name='Mystery Skinks')
		self.assertEqual(LiveAnimalPost.objects.get(pk=listing['id']).species, species)
		species_request.refresh_from_db()
		self.assertEqual((species_request.status, species_request.species, species_request.reviewed_by), ('approved', species, self.staff))
		self.assertEqual(self.public_titles(), ['Skink'])

	def test_admin_refuses_to_add_a_species_that_already_exists(self):
		self.create(requested_species='Pythons Of Review')
		self.client.force_login(self.staff)
		response = self.client.post(
			reverse('admin:post_speciesrequest_change', args=[SpeciesRequest.objects.get().id]),
			{'decision': 'create', 'new_species_name': 'review pythons', 'species': '', 'staff_note': ''},
		)
		self.assertEqual(response.status_code, 200)  # the form comes back with an error
		self.assertEqual(Species.objects.filter(name__iexact='review pythons').count(), 1)
		self.assertEqual(SpeciesRequest.objects.get().status, 'pending')

	def test_rejected_name_keeps_the_listing_unpublished_until_a_listed_species_is_chosen(self):
		listing = self.create(requested_species='Dragon').data
		mail.outbox.clear()
		with self.captureOnCommitCallbacks(execute=True):
			self.catalog.reject(SpeciesRequest.objects.get(), self.staff, 'Not a real species')
		alert = Alert.objects.get()
		self.assertEqual(alert.account, self.seller)
		self.assertIn('Not a real species', alert.text['en']['body'])
		self.assertEqual(alert.link, f'/postinput?edit={listing["id"]}&category=live_animal')

		detail_url = reverse('live-animal-detail', args=[listing['id']])
		self.client.force_authenticate(self.seller)
		self.assertEqual(self.client.get(detail_url).data['species_review']['status'], 'rejected')
		# Other edits still save (the listing stays unpublished)...
		response = self.client.patch(detail_url, {'requested_species': 'Dragon', 'price': '2500.00'}, format='json')
		self.assertEqual(response.status_code, 200, response.data)
		self.assertEqual(self.public_titles(), [])
		# ...another seller is told straight away that the name isn't accepted...
		response = self.create(self.other_seller, requested_species='dragon')
		self.assertEqual(response.status_code, 400)
		self.assertIn('Not a real species', str(response.data['species']))
		# ...and choosing a listed species publishes it.
		self.client.force_authenticate(self.seller)
		self.assertEqual(self.client.patch(detail_url, {'species': self.pythons.id}, format='json').status_code, 200)
		self.assertEqual(self.public_titles(), ['Skink'])

	def test_request_no_listing_waits_on_any_more_is_dropped(self):
		listing = self.create(requested_species='Mystery Skink').data
		self.client.patch(reverse('live-animal-detail', args=[listing['id']]), {'species': self.pythons.id}, format='json')
		self.assertFalse(SpeciesRequest.objects.exists())

		listing = self.create(requested_species='Mystery Skink').data
		self.client.delete(reverse('live-animal-detail', args=[listing['id']]))
		self.assertFalse(SpeciesRequest.objects.exists())

		# Staff deleting it in the admin drops the request too.
		listing = self.create(requested_species='Mystery Skink').data
		LiveAnimalPost.objects.filter(pk=listing['id']).delete()
		self.assertFalse(SpeciesRequest.objects.exists())

	def test_search_alerts_skip_listings_waiting_on_review(self):
		from datetime import timedelta
		from django.utils import timezone
		from .search_alerts import matching_listings
		self.create(requested_species='Mystery Skink')
		saved = SavedSearch.objects.create(account=self.other_seller, name='skinks', query='search=skink', last_alerted_at=timezone.now() - timedelta(days=1))
		self.assertEqual(list(matching_listings(saved, saved.last_alerted_at)), [])

	def test_species_list_includes_aliases(self):
		species = self.client.get(reverse('species-detail', args=[self.pythons.id])).data
		self.assertEqual(species['aliases'], ['審核球蟒'])


class SpeciesCatalogTests(APITestCase):
	"""The species list seeded by migration 0018, with the other names people use for each species."""

	def setUp(self):
		self.seller = Account.objects.create_user(
			username='catalog-seller', email='catalog@example.com', password='pass1234', account_type='commercial', is_paid_account=True,
		)
		LiveAnimalPost.objects.all().delete()  # ignore the sample listings from migration 0006
		self.client.force_authenticate(self.seller)

	def create(self, requested_species):
		return self.client.post(reverse('live-animal-list'), {
			'title': f'A {requested_species}', 'description': 'd', 'price': '100.00', 'location': 'TPE', 'contact_info': {},
			'requested_species': requested_species, 'sex': 'unsexed', 'life_stage': 'adult', 'shipping_methods': [],
		}, format='json')

	def test_common_names_scientific_names_and_chinese_names_pick_the_same_species(self):
		for typed, expected in [
			('球蟒', 'Ball Pythons'), ('royal python', 'Ball Pythons'), ('Python regius', 'Ball Pythons'),
			('Elaphe guttata', 'Corn Snakes'), ('蘇卡達', 'Sulcata Tortoises'), ('blue tongue skink', 'Blue-tongued Skinks'),
			('Red-cheeked Mud Turtle', '紅面蛋'),
		]:
			response = self.create(typed)
			self.assertEqual(response.status_code, 201, response.data)
			self.assertEqual(response.data['species_name'], expected, typed)
		self.assertFalse(SpeciesRequest.objects.exists())

	def test_search_finds_listings_by_any_name_of_their_species(self):
		self.create('Ball Python')
		self.client.force_authenticate(None)
		for term in ('球蟒', 'regius', 'ball'):
			self.assertEqual(self.client.get(reverse('live-animal-list'), {'search': term}).data['count'], 1, term)

	def test_every_alias_picks_one_species(self):
		from .species import normalize
		names = [normalize(name) for name in SpeciesAlias.objects.values_list('name', flat=True)]
		names += [normalize(name) for name in Species.objects.values_list('name', flat=True).distinct()]
		self.assertEqual(len(names), len(set(names)))


@override_settings(FRONTEND_URL='https://www.reptiles.example')
class SitemapTests(APITestCase):
	def setUp(self):
		self.seller = Account.objects.create_user(username='seller', email='seller@example.com', password='pass1234')
		self.hidden_seller = Account.objects.create_user(username='hidden', email='hidden@example.com', password='pass1234')
		species = Species.objects.create(name='Ball Pythons')
		listing = {'description': 'Healthy', 'contact_info': '{}'}
		self.live = LiveAnimalPost.objects.create(account=self.seller, species=species, title='For sale', **listing)
		self.sold = LiveAnimalPost.objects.create(
			account=self.seller, species=species, title='Sold', status=LiveAnimalPost.Status.SOLD, **listing,
		)
		self.hidden = LiveAnimalPost.objects.create(
			account=self.hidden_seller, species=species, title='Hidden', is_hidden=True, **listing,
		)
		self.awaiting_species = LiveAnimalPost.objects.create(
			account=self.hidden_seller, species_request=SpeciesRequest.objects.create(name='Mystery gecko'),
			title='Unreviewed species', **listing,
		)
		self.equipment = EquipmentPost.objects.create(account=self.seller, title='Heat lamp', **listing)

	def get_sitemap(self):
		self.client.logout()
		response = self.client.get('/sitemap.xml')
		self.assertEqual(response.status_code, 200)
		self.assertEqual(response['Content-Type'], 'application/xml')
		return response.content.decode()

	def test_lists_public_pages_and_listings_for_sale_on_the_frontend_host(self):
		body = self.get_sitemap()
		for path in ('/', '/marketplace', '/auctions', f'/posts/{self.live.id}', f'/equipment/{self.equipment.id}', f'/sellers/{self.seller.id}'):
			self.assertIn(f'<loc>https://www.reptiles.example{path}</loc>', body)

	def test_leaves_out_sold_hidden_and_unpublished_listings_and_their_sellers(self):
		body = self.get_sitemap()
		for post in (self.sold, self.hidden, self.awaiting_species):
			self.assertNotIn(f'/posts/{post.id}<', body)
		self.assertNotIn(f'/sellers/{self.hidden_seller.id}<', body)


@override_settings(FRONTEND_URL='https://www.reptiles.example')
class SharePreviewTests(APITestCase):
	"""The link-preview page LINE reads when a listing is shared (post/share.py)."""

	def setUp(self):
		self.seller = Account.objects.create_user(
			username='seller', email='seller@example.com', password='pass1234',
			phone_number='0912345678', line_id='seller-line', contact_email='c@example.com',
		)
		species = Species.objects.create(name='Leopard Geckos')
		self.listing = LiveAnimalPost.objects.create(
			account=self.seller, species=species, title='Tremper <b>Albino</b>', description='Calm',
			price='1800.00', location='TPE', contact_info='{"line": "seller-line"}',
			image='https://cdn.example/cover.jpg',
		)
		self.equipment = EquipmentPost.objects.create(
			account=self.seller, title='Heat lamp', description='', price=None, contact_info='{}', category='lighting',
		)

	def test_a_shared_listing_previews_with_its_title_price_place_and_photo_then_redirects(self):
		response = self.client.get(f'/s/posts/{self.listing.id}')

		self.assertEqual(response.status_code, 200)
		body = response.content.decode()
		self.assertIn('<meta property="og:title" content="Tremper &lt;b&gt;Albino&lt;/b&gt;">', body)
		self.assertIn('NT$1,800 · 臺北市 · Leopard Geckos', body)
		self.assertIn('<meta property="og:image" content="https://cdn.example/cover.jpg">', body)
		self.assertIn(f'url=https://www.reptiles.example/posts/{self.listing.id}"', body)
		self.assertIn('noindex', body)

	def test_the_preview_never_carries_contact_details(self):
		body = self.client.get(f'/s/posts/{self.listing.id}').content.decode()

		for private in ('0912345678', 'seller-line', 'c@example.com', 'seller@example.com', 'Calm'):
			self.assertNotIn(private, body)

	def test_hidden_and_unreviewed_listings_get_the_generic_card(self):
		self.listing.is_hidden = True
		self.listing.save()
		response = self.client.get(f'/s/posts/{self.listing.id}')

		self.assertEqual(response.status_code, 404)
		body = response.content.decode()
		self.assertNotIn('Albino', body)
		self.assertIn('https://www.reptiles.example/marketplace', body)

		waiting = LiveAnimalPost.objects.create(
			account=self.seller, species_request=SpeciesRequest.objects.create(name='Mystery gecko'),
			title='Secret', description='', contact_info='{}',
		)
		self.assertEqual(self.client.get(f'/s/posts/{waiting.id}').status_code, 404)

	def test_a_sold_listing_says_so(self):
		self.listing.status = LiveAnimalPost.Status.SOLD
		self.listing.save()

		self.assertIn('已售出 Sold', self.client.get(f'/s/posts/{self.listing.id}').content.decode())

	def test_equipment_without_a_price_or_photo_uses_the_site_image(self):
		body = self.client.get(f'/s/equipment/{self.equipment.id}').content.decode()

		self.assertIn('價格私訊 Price on request', body)
		self.assertIn('https://www.reptiles.example/og-image.png', body)
		self.assertIn(f'https://www.reptiles.example/equipment/{self.equipment.id}', body)

	def test_an_uploaded_cover_gets_an_absolute_url(self):
		self.listing.image = '/media/listing_photos/a.jpg'
		self.listing.save()

		self.assertIn('content="http://testserver/media/listing_photos/a.jpg"', self.client.get(f'/s/posts/{self.listing.id}').content.decode())


class LineChatTests(APITestCase):
	"""'Message seller on LINE': opt-in, signed-in only, and limited so LINE IDs can't be harvested."""

	def setUp(self):
		self.seller = Account.objects.create_user(
			username='seller', email='seller@example.com', password='pass1234', line_id='gecko.mei', line_chat_enabled=True,
		)
		self.buyer = Account.objects.create_user(username='buyer', email='buyer@example.com', password='pass1234')
		self.species = Species.objects.create(name='Leopard Geckos')
		self.listing = self.make_listing(self.seller)
		self.equipment = EquipmentPost.objects.create(account=self.seller, title='Tank', description='', contact_info='{}')

	def make_listing(self, seller, **fields):
		return LiveAnimalPost.objects.create(account=seller, species=self.species, title='Gecko', description='', contact_info='{}', **fields)

	def url(self, listing=None, kind='live-animal'):
		return reverse(f'{kind}-line-chat', kwargs={'pk': (listing or self.listing).pk})

	def test_a_signed_in_buyer_gets_the_sellers_line_link(self):
		self.client.force_authenticate(self.buyer)

		response = self.client.post(self.url())

		self.assertEqual(response.status_code, 200)
		self.assertEqual(response.data, {'line_url': 'https://line.me/R/ti/p/~gecko.mei'})
		reveal = LineChatReveal.objects.get()
		self.assertEqual((reveal.viewer, reveal.seller, reveal.post), (self.buyer, self.seller, self.listing))

	def test_official_accounts_open_by_their_at_name(self):
		self.seller.line_id = '@geckoshop'
		self.seller.save()
		self.client.force_authenticate(self.buyer)

		self.assertEqual(self.client.post(self.url(self.equipment, 'equipment')).data['line_url'], 'https://line.me/R/ti/p/@geckoshop')

	def test_signed_out_visitors_get_nothing(self):
		response = self.client.post(self.url())

		self.assertIn(response.status_code, (401, 403))
		self.assertNotIn('gecko.mei', response.content.decode())

	def test_an_unconfirmed_email_is_refused(self):
		self.buyer.email_verified = False
		self.buyer.save()
		self.client.force_authenticate(self.buyer)

		self.assertEqual(self.client.post(self.url()).status_code, 403)

	def test_reading_the_action_is_not_allowed(self):
		self.client.force_authenticate(self.buyer)

		self.assertEqual(self.client.get(self.url()).status_code, 405)

	def test_a_seller_who_has_not_opted_in_is_never_revealed(self):
		self.seller.line_chat_enabled = False
		self.seller.save()
		self.client.force_authenticate(self.buyer)

		response = self.client.post(self.url())

		self.assertEqual(response.status_code, 400)
		self.assertNotIn('gecko.mei', response.content.decode())
		self.assertFalse(LineChatReveal.objects.exists())

	def test_sold_and_own_listings_are_refused(self):
		self.client.force_authenticate(self.seller)
		self.assertEqual(self.client.post(self.url()).status_code, 400)

		self.listing.status = LiveAnimalPost.Status.SOLD
		self.listing.save()
		self.client.force_authenticate(self.buyer)
		self.assertEqual(self.client.post(self.url()).status_code, 400)

	def test_listings_show_only_whether_line_messages_are_on(self):
		data = self.client.get(reverse('live-animal-detail', kwargs={'pk': self.listing.pk})).data

		self.assertIs(data['seller']['line_chat'], True)
		self.assertNotIn('gecko.mei', json.dumps(data, default=str))

	@override_settings(LINE_CHAT_DAILY_SELLER_LIMIT=2)
	def test_a_buyer_can_only_collect_a_few_sellers_a_day(self):
		listings = [self.listing]
		for index in range(2):
			other = Account.objects.create_user(
				username=f'other{index}', email=f'o{index}@example.com', line_id=f'other{index}', line_chat_enabled=True,
			)
			listings.append(self.make_listing(other))
		self.client.force_authenticate(self.buyer)

		self.assertEqual(self.client.post(self.url(listings[0])).status_code, 200)
		self.assertEqual(self.client.post(self.url(listings[1])).status_code, 200)
		blocked = self.client.post(self.url(listings[2]))
		self.assertEqual(blocked.status_code, 429)
		self.assertNotIn('other1', blocked.content.decode())
		# A seller already opened today can still be reached again.
		self.assertEqual(self.client.post(self.url(listings[0])).status_code, 200)

	@override_settings(LINE_CHAT_DAILY_SELLER_LIMIT=1)
	def test_the_daily_limit_resets_after_24_hours(self):
		from datetime import timedelta
		from django.utils import timezone

		other = Account.objects.create_user(username='other', email='o@example.com', line_id='otherline', line_chat_enabled=True)
		LineChatReveal.objects.create(viewer=self.buyer, seller=other, live_animal_post=self.make_listing(other))
		LineChatReveal.objects.update(created_at=timezone.now() - timedelta(hours=25))
		self.client.force_authenticate(self.buyer)

		self.assertEqual(self.client.post(self.url()).status_code, 200)


class LineChatSettingTests(APITestCase):
	def setUp(self):
		self.account = Account.objects.create_user(username='keeper', email='k@example.com', password='pass1234')
		self.client.force_authenticate(self.account)

	def patch(self, **fields):
		return self.client.patch(reverse('profile'), fields, format='json')

	def test_turning_on_line_messages_needs_a_line_id(self):
		response = self.patch(line_chat_enabled=True)

		self.assertEqual(response.status_code, 400)
		self.assertIn('line_chat_enabled', response.data)

	def test_a_seller_turns_on_line_messages_with_their_line_id(self):
		response = self.patch(line_id='gecko_keeper', line_chat_enabled=True)

		self.assertEqual(response.status_code, 200, response.data)
		self.account.refresh_from_db()
		self.assertTrue(self.account.line_chat_enabled)

	def test_clearing_the_line_id_turns_line_messages_off(self):
		self.patch(line_id='gecko_keeper', line_chat_enabled=True)

		self.assertEqual(self.patch(line_id='').status_code, 200)
		self.account.refresh_from_db()
		self.assertFalse(self.account.line_chat_enabled)

	def test_a_malformed_line_id_is_refused(self):
		response = self.patch(line_id='not a line id!')

		self.assertEqual(response.status_code, 400)
		self.assertIn('line_id', response.data)


def patterned_photo(seed, size=(400, 300), fmt='JPEG', name='photo.jpg'):
	"""A photo with a distinct pattern per seed, so different seeds hash far apart."""
	import random

	rng = random.Random(seed)
	image = Image.new('RGB', (16, 12))
	image.putdata([tuple(rng.randrange(256) for _ in range(3)) for _ in range(16 * 12)])
	image = image.resize(size, Image.Resampling.NEAREST)
	buffer = io.BytesIO()
	image.save(buffer, format=fmt, quality=85)
	return SimpleUploadedFile(name, buffer.getvalue(), content_type=f'image/{fmt.lower()}')


class PhotoHashTests(APITestCase):
	def test_resized_and_recompressed_copies_hash_alike(self):
		from .duplicates import PHOTO_MATCH_BITS, hash_distance, photo_hash

		original = photo_hash(patterned_photo(1))
		copy = photo_hash(patterned_photo(1, size=(800, 600), fmt='PNG', name='copy.png'))
		other = photo_hash(patterned_photo(2))

		self.assertLessEqual(hash_distance(original, copy), PHOTO_MATCH_BITS)
		self.assertGreater(hash_distance(original, other), PHOTO_MATCH_BITS)
		self.assertRegex(original, r'^[0-9a-f]{16}$')


class DuplicateListingTests(APITestCase):
	"""A seller posting the same animal again (post/duplicates.py)."""

	def setUp(self):
		self.media_root = tempfile.mkdtemp()
		self.addCleanup(shutil.rmtree, self.media_root, ignore_errors=True)
		override = override_settings(MEDIA_ROOT=self.media_root)
		override.enable()
		self.addCleanup(override.disable)
		self.seller = Account.objects.create_user(username='seller', email='seller@example.com', password='pass1234')
		self.species = Species.objects.create(name='Leopard Geckos')
		self.client.force_authenticate(self.seller)

	def create(self, **overrides):
		payload = {
			'title': 'Tremper Albino · Female', 'price': '1800.00', 'location': 'TPE', 'species': self.species.id,
			'sex': '0.1', 'shipping_methods': ['localPickup'],
		}
		payload.update(overrides)
		return self.client.post(reverse('live-animal-list'), payload, format='json')

	def upload(self, post_id, photos, **extra):
		return self.client.post(reverse('live-animal-photos', args=[post_id]), {'photos': photos, **extra}, format='multipart')

	def test_posting_the_same_listing_again_is_stopped_with_a_pointer_to_the_first(self):
		first = self.create().data

		response = self.create(title='  tremper albino - female ')

		self.assertEqual(response.status_code, 400)
		self.assertIn('already have this listing', response.data['detail'])
		self.assertEqual(response.data['duplicate_of'], [{'id': first['id'], 'category': 'live_animal', 'title': first['title']}])
		self.assertEqual(LiveAnimalPost.objects.count(), 1)

	def test_a_seller_can_confirm_it_is_a_different_animal(self):
		self.create()

		response = self.create(confirm_not_duplicate=True)

		self.assertEqual(response.status_code, 201, response.data)
		self.assertNotIn('confirm_not_duplicate', response.data)
		self.assertTrue(LiveAnimalPost.objects.get(pk=response.data['id']).duplicate_confirmed)

	def test_a_different_price_species_or_title_is_not_a_duplicate(self):
		self.create()
		other_species = Species.objects.create(name='Crested Geckos')

		self.assertEqual(self.create(price='2000.00').status_code, 201)
		self.assertEqual(self.create(species=other_species.id).status_code, 201)
		self.assertEqual(self.create(title='Tremper Albino · Male').status_code, 201)

	def test_sold_listings_and_other_sellers_do_not_count(self):
		first = self.create().data
		LiveAnimalPost.objects.filter(pk=first['id']).update(status=LiveAnimalPost.Status.SOLD)
		self.assertEqual(self.create().status_code, 201)

		other = Account.objects.create_user(username='other', email='o@example.com', password='pass1234')
		self.client.force_authenticate(other)
		self.assertEqual(self.create().status_code, 201)

	def test_editing_a_listing_is_never_called_a_duplicate(self):
		first = self.create().data
		second = self.create(title='Another gecko').data

		response = self.client.patch(reverse('live-animal-detail', args=[second['id']]), {'title': first['title']}, format='json')

		self.assertEqual(response.status_code, 200)

	def test_equipment_duplicates_are_caught_too(self):
		payload = {'title': 'Exo Terra 45x45x60', 'price': '2500', 'location': 'TPE', 'category': 'enclosure', 'condition': 1}
		self.assertEqual(self.client.post(reverse('equipment-list'), payload, format='json').status_code, 201)

		response = self.client.post(reverse('equipment-list'), payload, format='json')

		self.assertEqual(response.status_code, 400)
		self.assertEqual(response.data['duplicate_of'][0]['category'], 'equipment')

	def test_reusing_photos_from_another_unsold_listing_is_stopped(self):
		first = self.create().data
		self.assertEqual(self.upload(first['id'], [patterned_photo(7)]).status_code, 200)
		second = self.create(title='A different title', price='999').data

		response = self.upload(second['id'], [patterned_photo(7, size=(1200, 900), name='again.jpg')])

		self.assertEqual(response.status_code, 400)
		self.assertIn('photos are already on your listing', response.data['detail'])
		self.assertEqual(response.data['duplicate_of'][0]['id'], first['id'])
		self.assertEqual(LiveAnimalPost.objects.get(pk=second['id']).gallery, [])

	def test_photos_can_be_kept_after_confirming(self):
		first = self.create().data
		self.upload(first['id'], [patterned_photo(7)])
		second = self.create(title='Clutch mate', price='999').data

		response = self.upload(second['id'], [patterned_photo(7)], confirm_not_duplicate='true')

		self.assertEqual(response.status_code, 200)
		post = LiveAnimalPost.objects.get(pk=second['id'])
		self.assertTrue(post.duplicate_confirmed)
		self.assertEqual(len(post.photo_hashes), 1)

	def test_new_photos_and_a_listings_own_photos_are_fine(self):
		first = self.create().data
		self.assertEqual(self.upload(first['id'], [patterned_photo(7)]).status_code, 200)
		kept = LiveAnimalPost.objects.get(pk=first['id']).gallery[0]

		# Re-saving the same listing's photos (kept by URL, plus a new one) is not a duplicate.
		response = self.client.post(
			reverse('live-animal-photos', args=[first['id']]),
			{'photos': [patterned_photo(8)], 'order': json.dumps([kept, 'new:0'])}, format='multipart',
		)
		self.assertEqual(response.status_code, 200, response.data)
		self.assertEqual(set(LiveAnimalPost.objects.get(pk=first['id']).photo_hashes), set(response.data['gallery']))

		second = self.create(title='Another', price='1').data
		self.assertEqual(self.upload(second['id'], [patterned_photo(9)]).status_code, 200)

	def test_photos_of_a_sold_listing_can_be_used_again(self):
		first = self.create().data
		self.upload(first['id'], [patterned_photo(7)])
		LiveAnimalPost.objects.filter(pk=first['id']).update(status=LiveAnimalPost.Status.SOLD)
		second = self.create(title='Relisted', price='1').data

		self.assertEqual(self.upload(second['id'], [patterned_photo(7)]).status_code, 200)
