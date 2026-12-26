import json
from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework import serializers
from common.contact_text import NoContactTextMixin
from . import clutch as clutch_listing
from . import duplicates
from . import protected
from . import species as species_catalog
from .models import ClutchAnimal, ContactRequest, EquipmentPost, LiveAnimalPost, SavedSearch, Species
from account.serializers import PublicSellerSerializer


class PostLimitSerializerMixin:
    def validate(self, attrs):
        account = self.context['request'].user
        existing_post_count = LiveAnimalPost.objects.filter(account=account).count()
        existing_post_count += EquipmentPost.objects.filter(account=account).count()

        if self.instance is None and not account.can_create_post(existing_post_count):
            raise serializers.ValidationError({
                'detail': _('Post limit reached. This account allows %(count)s posts.') % {'count': account.max_post_count}
            })

        # Photos are only set through the photos action (ListingPhotoUploadSerializer), which enforces
        # the per-listing image limit; `image` and `gallery` are read-only here.

        # Bidders are paying deposits on a running auction, so the listing can't be marked reserved or
        # sold under them; the auction decides who gets it.
        new_status = attrs.get('status')
        # Only the expiry job expires a listing (post/expiry.py); sellers renew or change it from there.
        if new_status == 'expired' and (self.instance is None or self.instance.status != 'expired'):
            raise serializers.ValidationError({'status': _("A listing can't be set to expired.")})
        if self.instance is not None and new_status and new_status != self.instance.Status.AVAILABLE:
            from auction.models import Auction
            if self.instance.auctions.filter(status=Auction.Status.ACTIVE).exists():
                raise serializers.ValidationError({
                    'status': _("This listing has a running auction. It can't be marked reserved or sold until the auction ends.")
                })

        return attrs

class RenewalFlagMixin(serializers.Serializer):
    """`needs_renewal`, for the seller only: the listing expired or was flagged as stale (post/expiry.py)."""
    needs_renewal = serializers.SerializerMethodField()

    def update(self, instance, validated_data):
        # A seller editing a listing that's still on sale shows it's still for sale: the expiry clock
        # starts again. An expired one still needs "Renew" (post/expiry.py) to come back.
        if instance.status != 'expired':
            from django.utils import timezone
            instance.renewed_at, instance.expiry_warned_at = timezone.now(), None
        return super().update(instance, validated_data)

    def get_needs_renewal(self, obj):
        request = self.context.get('request')
        if not request or getattr(request.user, 'pk', None) != obj.account_id:
            return None
        return obj.status == 'expired' or obj.expiry_warned_at is not None


class DuplicateCheckMixin(serializers.Serializer):
    """
    Refuses a new listing that repeats one of the seller's own unsold listings (post/duplicates.py)
    unless `confirm_not_duplicate` says it's a different animal. Each serializer calls
    check_duplicate() at the end of its validate(), once the species is resolved.
    """
    confirm_not_duplicate = serializers.BooleanField(write_only=True, required=False, default=False)

    def check_duplicate(self, attrs):
        confirmed = attrs.pop('confirm_not_duplicate', False)
        if self.instance is not None:
            return attrs
        existing = duplicates.find_text_duplicate(self.context['request'].user, self.Meta.model, attrs)
        if existing is not None:
            if not confirmed:
                raise duplicates.duplicate_error(existing, 'text')
            attrs['duplicate_confirmed'] = True
        return attrs


class OwnerOnlyContactInfoMixin:
    """Only the listing's owner sees contact_info; everyone else gets it via the /contact/ action."""

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        if not request or instance.account_id != request.user.id:
            data.pop('contact_info', None)
        return data


MAX_PHOTO_SIZE_BYTES = 5 * 1024 * 1024
# Uploads are decoded to strip their metadata (post/photos.py). A small file can still decode to a huge
# image, so this caps the memory one photo can take; phone cameras stay well below it.
MAX_PHOTO_PIXELS = 50_000_000


class ListingPhotoUploadSerializer(serializers.Serializer):
    """
    Validates a multipart request that sets a listing's photos, in one of two forms:
    - `photos` + `cover_index`: the uploads replace every existing photo;
    - `order` (+ optional `photos`): the final photos, cover first. Each entry is either one of the
      listing's current photo URLs (kept as is) or "new:<n>", the n-th uploaded file. Existing photos
      left out are removed, so this also reorders and deletes without re-uploading.
    """
    NEW_PREFIX = 'new:'

    photos = serializers.ListField(child=serializers.ImageField(), required=False, default=list)
    cover_index = serializers.IntegerField(min_value=0, default=0)
    order = serializers.ListField(child=serializers.CharField(), required=False, allow_null=True, default=None)

    def validate_photos(self, photos):
        for photo in photos:
            if photo.size > MAX_PHOTO_SIZE_BYTES:
                raise serializers.ValidationError(_('"%(name)s" is larger than 5 MB.') % {'name': photo.name})
            width, height = photo.image.size
            if width * height > MAX_PHOTO_PIXELS:
                raise serializers.ValidationError(
                    _('"%(name)s" has too many pixels. Use a photo under 50 megapixels.') % {'name': photo.name}
                )
        return photos

    def validate(self, attrs):
        photos, order = attrs['photos'], attrs['order']
        if order is None:
            if not photos:
                raise serializers.ValidationError({'photos': _('Add at least one photo.')})
            if attrs['cover_index'] >= len(photos):
                raise serializers.ValidationError({'cover_index': _('Cover index is out of range.')})
            order = [f'{self.NEW_PREFIX}{attrs["cover_index"]}'] + [
                f'{self.NEW_PREFIX}{index}' for index in range(len(photos)) if index != attrs['cover_index']
            ]
        self._check_order(order, photos)
        account = self.context['request'].user
        if not account.can_upload_images(len(order)):
            raise serializers.ValidationError(
                {'photos': _('Image limit exceeded. This account allows %(count)s images per post.') % {'count': account.max_images_per_post}}
            )
        attrs['order'] = order
        return attrs

    def _check_order(self, order, photos):
        # Only the listing's own photos can be kept: anything else would let a seller point the listing
        # at arbitrary URLs.
        post = self.context['post']
        current = set(post.gallery or []) | ({post.image} if post.image else set())
        used_new = []
        for entry in order:
            if entry.startswith(self.NEW_PREFIX):
                index = entry[len(self.NEW_PREFIX):]
                if not index.isdigit() or int(index) >= len(photos):
                    raise serializers.ValidationError({'order': _('Photo order refers to a file that was not uploaded.')})
                used_new.append(int(index))
            elif entry not in current:
                raise serializers.ValidationError({'order': _('Photo order refers to a photo this listing does not have.')})
        if len(set(order)) != len(order) or sorted(used_new) != list(range(len(photos))):
            raise serializers.ValidationError({'order': _('Each photo must appear in the order exactly once.')})


class SpeciesSerializer(serializers.ModelSerializer):
    # Other names that pick this species, so the editor can suggest it for them too.
    aliases = serializers.SlugRelatedField(many=True, read_only=True, slug_field='name')
    # Public listings of this species for sale now, so the marketplace's species filter can put the
    # species people actually sell first (SpeciesViewSet annotates it).
    listing_count = serializers.IntegerField(read_only=True, default=0)
    has_care_sheet = serializers.BooleanField(read_only=True, default=False)

    class Meta:
        model = Species
        # trade_rule is "allowed" or "permit" here (prohibited species aren't listed), so the editor can
        # ask for a permit number as soon as one is picked.
        fields = ['id', 'name', 'aliases', 'listing_count', 'has_care_sheet', 'trade_rule', 'trade_rule_note', 'cites_appendix']


class ContactInfoField(serializers.Field):
    # Legacy: what gets shared with a buyer comes from the account (Account.contact_details()), so
    # clients may leave this out; a new listing then stores an empty object.
    def __init__(self, **kwargs):
        kwargs.setdefault('required', False)
        super().__init__(**kwargs)

    def to_representation(self, value):
        if isinstance(value, dict):
            return value
        try:
            return json.loads(value)
        except (TypeError, json.JSONDecodeError):
            return {'phone': value} if value else {}

    def to_internal_value(self, value):
        if isinstance(value, dict):
            return json.dumps(value)
        return str(value)

class FavoriteFlagMixin(serializers.Serializer):
    # Whether the viewer saved the listing; the viewsets annotate it (FavoritesMixin), else False.
    is_favorite = serializers.SerializerMethodField()

    def get_is_favorite(self, obj):
        return bool(getattr(obj, 'is_favorite', False))


class CompactListMixin:
    """
    Lists of listings (the marketplace, a seller's page, saved and similar listings) only feed the
    cards, so they leave out the long text and the full photo list that only the listing page shows.
    The viewsets ask for this through the `compact` context flag (CompactListingsMixin).
    """
    LIST_OMITTED_FIELDS = ('description', 'guide_notes', 'gallery', 'clutch')

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if self.context.get('compact'):
            for field in self.LIST_OMITTED_FIELDS:
                data.pop(field, None)
        return data


class PublicListingFieldsMixin(serializers.Serializer):
    """Read-only fields the listing detail page shows for both listing types."""
    seller = PublicSellerSerializer(source='account', read_only=True)
    posted_days = serializers.SerializerMethodField()
    # The price before the latest cut, while the cut is recent (PriceDropMixin annotates it), else null.
    price_was = serializers.SerializerMethodField()

    def get_price_was(self, obj):
        was = getattr(obj, 'price_was', None)
        if was is None or obj.price is None or was <= obj.price or obj.status != obj.Status.AVAILABLE:
            return None
        return str(was)

    def get_posted_days(self, obj):
        return max(0, (timezone.now() - obj.created_at).days)


class EquipmentPostSerializer(NoContactTextMixin, RenewalFlagMixin, DuplicateCheckMixin, CompactListMixin, FavoriteFlagMixin, OwnerOnlyContactInfoMixin, PostLimitSerializerMixin, PublicListingFieldsMixin, serializers.ModelSerializer):
    contact_free_fields = ('title', 'description', 'genetics', 'guide_notes', 'trade_wants')
    contact_info = ContactInfoField()

    class Meta:
        model = EquipmentPost
        fields = [
            'id', 'status', 'title', 'description', 'price', 'location', 'contact_info', 'is_hidden',
            'category', 'condition', 'shipping_methods', 'image', 'gallery', 'thumbnail', 'created_at', 'updated_at',
            'seller', 'posted_days', 'is_favorite', 'confirm_not_duplicate', 'needs_renewal',
            'open_to_trades', 'trade_wants',
            'price_was',
        ]
        read_only_fields = [
            'id', 'created_at', 'updated_at', 'seller', 'posted_days', 'is_hidden', 'is_favorite', 'image', 'gallery',
            'thumbnail',
        ]
    
    def validate(self, attrs):
        return self.check_duplicate(super().validate(attrs))

    def create(self, validated_data):
        # Set the account from the request user
        validated_data['account'] = self.context['request'].user
        validated_data.setdefault('contact_info', '{}')
        return super().create(validated_data)


class ClutchAnimalSerializer(NoContactTextMixin, serializers.ModelSerializer):
    contact_free_fields = ('label', 'genetics')
    """One animal of a clutch listing. On write, `id` names an animal the listing already has."""
    id = serializers.IntegerField(required=False)
    genes = serializers.SerializerMethodField()
    price = serializers.DecimalField(max_digits=10, decimal_places=2, min_value=0, required=False, allow_null=True)
    # The code of this animal's public passport, if the seller made one (passports app).
    passport = serializers.SerializerMethodField()

    class Meta:
        model = ClutchAnimal
        fields = ['id', 'label', 'sex', 'genetics', 'genes', 'price', 'status', 'passport']
        read_only_fields = ['passport']

    def get_genes(self, obj):
        return [gene.strip() for gene in obj.genetics.split('/') if gene.strip()]

    def get_passport(self, obj):
        # Only on the listing itself (lists leave `clutch` out), so one small query per animal is fine.
        if not obj.pk:
            return None
        passport = obj.passports.filter(is_public=True).order_by('created_at').only('code').first()
        return passport.code if passport else None


class ClutchFieldsMixin(serializers.Serializer):
    """
    `clutch`: the animals of a clutch listing, in order (an empty list for a single animal), and
    `clutch_summary`: how many there are by status, which cards show. Writing `clutch` replaces the
    animals (post/clutch.py); the listing's price and status then follow them.
    """
    clutch = ClutchAnimalSerializer(many=True, required=False, source='clutch_animals')
    clutch_summary = serializers.SerializerMethodField()

    def get_clutch_summary(self, obj):
        return clutch_listing.summary(list(obj.clutch_animals.all()))

    def validate_clutch(self, animals):
        clutch_listing.check_animal_count(animals, self.context['request'].user)
        ids = [animal['id'] for animal in animals if animal.get('id')]
        if len(ids) != len(set(ids)):
            raise serializers.ValidationError(_('Each animal can only appear once.'))
        return animals

    def validate(self, attrs):
        attrs = super().validate(attrs)
        # An empty clutch for a listing that has none changes nothing.
        if attrs.get('clutch_animals') == [] and (self.instance is None or not self.instance.clutch_animals.exists()):
            attrs.pop('clutch_animals')
        if 'clutch_animals' in attrs and self.instance is not None:
            from auction.models import Auction
            if self.instance.auctions.filter(status=Auction.Status.ACTIVE).exists():
                raise serializers.ValidationError({
                    'clutch': [_("This listing has a running auction, so it can't be made into a clutch or have its clutch changed.")],
                })
        return attrs

    def save_with_clutch(self, save, validated_data):
        """Runs `save` (the ModelSerializer's create or update) and then writes the animals."""
        animals = validated_data.pop('clutch_animals', None)
        status = validated_data.get('status')
        status_changed = self.instance is not None and status is not None and status != self.instance.status
        post = save(validated_data)
        if animals is not None:
            clutch_listing.write_animals(post, animals)
        elif status_changed and post.clutch_animals.exists():
            clutch_listing.apply_listing_status(post, status)
            clutch_listing.sync(post)
        clutch_listing.forget_cached_animals(post)
        return post


class LiveAnimalPostSerializer(NoContactTextMixin, ClutchFieldsMixin, RenewalFlagMixin, DuplicateCheckMixin, CompactListMixin, FavoriteFlagMixin, OwnerOnlyContactInfoMixin, PostLimitSerializerMixin, PublicListingFieldsMixin, serializers.ModelSerializer):
    contact_free_fields = ('title', 'description', 'genetics', 'guide_notes', 'trade_wants')
    contact_info = ContactInfoField()
    # Null while the listing's species is under review (see species_review).
    species_name = serializers.CharField(source='species.name', read_only=True, allow_null=True)
    
    # Send `species` (an id from /posts/species/) or `requested_species` (a name as the seller typed
    # it). A name that matches a species or one of its aliases picks it; any other name is saved for
    # staff review and the listing stays unpublished until then (post/species.py).
    species = serializers.PrimaryKeyRelatedField(
        queryset=Species.objects.all(),
        required=False
    )
    requested_species = serializers.CharField(write_only=True, required=False, max_length=100)
    species_review = serializers.SerializerMethodField()
    species_trade = serializers.SerializerMethodField()
    
    # Convert genetics string to list on serialization
    genes = serializers.SerializerMethodField()
    # The animal's public passport code (passports app), on the listing page only.
    passport = serializers.SerializerMethodField()
    
    class Meta:
        model = LiveAnimalPost
        fields = [
            'id', 'status', 'title', 'description', 'price', 'location', 'contact_info', 'is_hidden',
            'species', 'species_name', 'requested_species', 'species_review', 'sex', 'genetics', 'genes', 'life_stage',
            'age_years', 'weight_grams', 'size_cm', 'diets', 'shipping_methods', 'is_rehoming', 'rehoming_reason',
            'image', 'gallery', 'thumbnail', 'guide_notes', 'created_at', 'updated_at',
            'seller', 'posted_days', 'is_favorite', 'confirm_not_duplicate', 'needs_renewal', 'passport',
            'clutch', 'clutch_summary', 'open_to_trades', 'trade_wants', 'permit_number', 'permit_status', 'permit_note', 'species_trade',
            'price_was',
        ]
        read_only_fields = [
            'id', 'created_at', 'updated_at', 'seller', 'is_hidden', 'species_name', 'species_review', 'genes', 'passport',
            'posted_days', 'is_favorite', 'image', 'gallery', 'thumbnail', 'clutch_summary', 'permit_status', 'permit_note',
        ]
        extra_kwargs = {'permit_number': {'required': False, 'allow_blank': True, 'max_length': 80}}

    # The permit number and staff's note are between the seller and staff; buyers only see that it was checked.
    OWNER_ONLY_FIELDS = ('permit_number', 'permit_note')

    def to_representation(self, instance):
        data = super().to_representation(instance)
        request = self.context.get('request')
        if not request or instance.account_id != request.user.id:
            for field in self.OWNER_ONLY_FIELDS:
                data.pop(field, None)
        return data

    def get_species_trade(self, obj):
        """Whether the species needs a permit, and its CITES appendix (post/protected.py), or null."""
        species = obj.species
        if species is None or (species.trade_rule == Species.TradeRule.ALLOWED and not species.cites_appendix):
            return None
        return {'rule': species.trade_rule, 'note': species.trade_rule_note, 'cites': species.cites_appendix}
    
    def get_passport(self, obj):
        # Lists skip it (one query per card); the listing page needs it for its passport link.
        if self.context.get('compact') or not obj.pk:
            return None
        passport = obj.passports.filter(is_public=True).order_by('created_at').only('code').first()
        return passport.code if passport else None

    def get_species_review(self, obj):
        """The typed species waiting on staff ("pending") or turned down ("rejected", with the reason)."""
        species_request = obj.species_request
        if species_request is None:
            return None
        return {'name': species_request.name, 'status': species_request.status, 'note': species_request.staff_note}

    def validate(self, attrs):
        attrs = super().validate(attrs)
        requested = attrs.pop('requested_species', '').strip()
        if requested and attrs.get('species'):
            raise serializers.ValidationError({'species': _('Choose a species from the list or type one, not both.')})
        if requested:
            attrs['species'] = species_catalog.find_species(requested)
            if attrs['species'] is None:
                attrs['species_request'] = self._species_request_for(requested)
        elif self.instance is None and not attrs.get('species'):
            raise serializers.ValidationError({'species': _('Choose a species.')})
        if attrs.get('species'):
            attrs['species_request'] = None
        self._check_protected(attrs, requested)
        self._check_rehoming(attrs)
        attrs = self.check_duplicate(attrs)

        # An unreviewed species unpublishes the listing, which would pull it out from under the bidders.
        if self.instance is not None and self.instance.species_id and attrs.get('species_request', None) is not None:
            from auction.models import Auction
            if self.instance.auctions.filter(status=Auction.Status.ACTIVE).exists():
                raise serializers.ValidationError({
                    'species': _("This listing has a running auction, so its species can't be changed to one that still needs review."),
                })
        return attrs

    def _check_protected(self, attrs, requested):
        """
        Refuse protected and banned species, and send listings of species that need a permit to staff
        (post/protected.py). Listings already up when staff changed a rule are left to apply_rule, so a
        seller can still mark one sold.
        """
        current = self.instance
        species_changed = 'species' in attrs and (current is None or attrs['species'] != current.species)
        species = attrs['species'] if 'species' in attrs else (current.species if current else None)
        if requested and species is None and protected.banned_group(requested):
            raise serializers.ValidationError({'species': protected.group_ban_message(requested)})
        if species is not None and species.trade_rule == Species.TradeRule.PROHIBITED and species_changed:
            raise serializers.ValidationError({'species': protected.prohibited_message(species)})
        number = attrs.get('permit_number', current.permit_number if current else '').strip()
        if 'permit_number' in attrs:
            attrs['permit_number'] = number
        needs_permit = species is not None and species.trade_rule == Species.TradeRule.PERMIT
        if needs_permit and not number and (species_changed or 'permit_number' in attrs):
            note = species.trade_rule_note
            raise serializers.ValidationError({'permit_number': [
                _('%(name)s needs a permit to be sold (%(note)s). Enter the permit or approval number.') % {'name': species.name, 'note': note}
                if note else _('%(name)s needs a permit to be sold. Enter the permit or approval number.') % {'name': species.name}
            ]})
        previous = current.permit_status if current else ''
        # A new number, or a different species, means staff look again.
        if species_changed or (current is not None and number != current.permit_number):
            previous = ''
        attrs['permit_status'] = protected.permit_status_for(species, number, previous)
        if attrs['permit_status'] != LiveAnimalPost.PermitStatus.REJECTED:
            attrs['permit_note'] = ''

    def _check_rehoming(self, attrs):
        """A rehoming listing is a free adoption: its price is 0, and it can't be put up while auctioned."""
        current = self.instance
        is_rehoming = attrs.get('is_rehoming', current.is_rehoming if current else False)
        if not is_rehoming:
            # Turning rehoming off (or never on) leaves no reason behind to show on a listing for sale.
            if 'is_rehoming' in attrs or 'rehoming_reason' in attrs:
                attrs['rehoming_reason'] = ''
            return
        # A free adoption is one animal; a litter to give away is listed one animal at a time.
        animals = attrs.get('clutch_animals')
        if animals or (animals is None and current is not None and current.clutch_animals.exists()):
            raise serializers.ValidationError({'clutch': [_("A rehoming listing is one animal, so it can't be a clutch.")]})
        price = attrs.get('price')
        if price:
            raise serializers.ValidationError({'price': _('Rehoming is free. Leave the price empty, or list the animal for sale instead.')})
        attrs['price'] = 0
        if current is not None and not current.is_rehoming:
            from auction.models import Auction
            if current.auctions.filter(status=Auction.Status.ACTIVE).exists():
                raise serializers.ValidationError({
                    'is_rehoming': _("This listing has a running auction, so it can't be changed to a free rehoming."),
                })

    def _species_request_for(self, name):
        """The request this listing should wait on for `name`; a new one is only created on save."""
        current = self.instance.species_request if self.instance is not None else None
        # Saving other changes to a listing that's already waiting (or was turned down) keeps its request.
        if current and species_catalog.normalize(current.name) == species_catalog.normalize(name):
            return current
        existing = species_catalog.find_open_request(name)
        if existing and existing.status == existing.Status.REJECTED:
            values = {'name': existing.name, 'note': existing.staff_note}
            message = (
                _('"%(name)s" isn\'t accepted as a species (%(note)s). Choose one from the list.') % values
                if existing.staff_note else
                _('"%(name)s" isn\'t accepted as a species. Choose one from the list.') % values
            )
            raise serializers.ValidationError({'species': message})
        return existing or name

    def _save_species_request(self, validated_data):
        # A name (rather than a request) means nobody has asked for this species yet.
        if isinstance(validated_data.get('species_request'), str):
            validated_data['species_request'] = species_catalog.request_species(validated_data['species_request'])

    @transaction.atomic
    def update(self, instance, validated_data):
        previous_request = instance.species_request
        self._save_species_request(validated_data)
        post = self.save_with_clutch(lambda data: super(LiveAnimalPostSerializer, self).update(instance, data), validated_data)
        if previous_request and previous_request != post.species_request:
            species_catalog.release(previous_request)
        return post

    def get_genes(self, obj):
        """Convert genetics string to list"""
        if obj.genetics:
            return [gene.strip() for gene in obj.genetics.split('/') if gene.strip()]
        return []
    
    @transaction.atomic
    def create(self, validated_data):
        # Set the account from the request user
        validated_data['account'] = self.context['request'].user
        validated_data.setdefault('contact_info', '{}')
        self._save_species_request(validated_data)
        return self.save_with_clutch(lambda data: super(LiveAnimalPostSerializer, self).create(data), validated_data)


class SavedSearchSerializer(serializers.ModelSerializer):
    """A saved marketplace search. `query` is checked against the real listing filters and stored in a
    stable form; `name` defaults to the search text."""
    name = serializers.CharField(max_length=100, required=False, allow_blank=True)

    class Meta:
        model = SavedSearch
        fields = ['id', 'name', 'listing_type', 'query', 'created_at']
        read_only_fields = ['id', 'created_at']

    def validate(self, attrs):
        from django.conf import settings
        from django.http import QueryDict
        from .search_alerts import normalize_query
        account = self.context['request'].user
        if self.instance is None and SavedSearch.objects.filter(account=account).count() >= settings.SAVED_SEARCH_LIMIT:
            raise serializers.ValidationError({
                'detail': _('You can keep up to %(count)s saved searches. Delete one to save another.') % {'count': settings.SAVED_SEARCH_LIMIT},
            })
        # Animals and equipment have different filters, so changing either field checks the two together.
        if 'query' in attrs or 'listing_type' in attrs:
            query = attrs['query'] if 'query' in attrs else self.instance.query
            listing_type = attrs.get('listing_type') or getattr(self.instance, 'listing_type', SavedSearch.ListingType.LIVE_ANIMAL)
            try:
                attrs['query'] = normalize_query(query, listing_type)
            except ValueError as error:
                raise serializers.ValidationError({
                    'query': _('This search has filters that can\'t be saved: %(names)s.') % {'names': ', '.join(error.args[0])},
                })
        # A blank name falls back to the search text. An edit that only changes the query (PATCH
        # without `name`) keeps the name the user gave it.
        if (self.instance is None or 'name' in attrs) and not attrs.get('name'):
            query = attrs['query'] if 'query' in attrs else self.instance.query
            attrs['name'] = QueryDict(query).get('search') or _('Marketplace search')
        return attrs


class InquirySerializer(serializers.ModelSerializer):
    """
    A contact request as its buyer or seller sees it (`role` says which the viewer is). The seller gets
    the buyer's details, which the buyer chose to send them; the buyer only ever sees the seller's public
    profile, as on the listing.
    """
    role = serializers.SerializerMethodField()
    listing = serializers.SerializerMethodField()
    seller = PublicSellerSerializer(source='post.account', read_only=True)
    buyer = serializers.SerializerMethodField()

    class Meta:
        model = ContactRequest
        fields = ['id', 'role', 'listing', 'seller', 'buyer', 'created_at', 'replied_at', 'wants_video', 'message']
        read_only_fields = fields

    def _is_seller(self, inquiry):
        return inquiry.post.account_id == self.context['request'].user.id

    def get_role(self, inquiry):
        return 'seller' if self._is_seller(inquiry) else 'buyer'

    def get_listing(self, inquiry):
        post = inquiry.post
        return {
            'id': post.id,
            'category': 'live_animal' if inquiry.live_animal_post_id else 'equipment',
            'title': post.title,
            'image': post.image,
        }

    def get_buyer(self, inquiry):
        if not self._is_seller(inquiry):
            return None
        return inquiry.requester.contact_details()
