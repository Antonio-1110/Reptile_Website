from django.db.models import Q
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework import serializers
from common.contact_text import NoContactTextMixin

from post.models import ClutchAnimal, LiveAnimalPost, Species

from . import reminders, services
from .models import Passport, PassportEntry

# The page shows this many log lines; older ones are rarely what a buyer wants to see.
ENTRY_LIMIT = 100


def _not_in_future(value):
    if value and value > timezone.localdate():
        raise serializers.ValidationError(_("This date can't be in the future."))
    return value


class PassportEntrySerializer(NoContactTextMixin, serializers.ModelSerializer):
    contact_free_fields = ('food', 'note')
    # breeder / keeper / previous_keeper: whose records these are, without naming later keepers.
    recorded_by_role = serializers.SerializerMethodField()
    can_delete = serializers.SerializerMethodField()

    class Meta:
        model = PassportEntry
        fields = ['id', 'kind', 'date', 'food', 'weight_grams', 'note', 'recorded_by_role', 'can_delete', 'created_at']
        read_only_fields = ['id', 'recorded_by_role', 'can_delete', 'created_at']
        extra_kwargs = {'weight_grams': {'min_value': 0}}

    def validate_date(self, value):
        return _not_in_future(value)

    def validate(self, attrs):
        if attrs.get('kind') == PassportEntry.Kind.WEIGHT and attrs.get('weight_grams') is None:
            raise serializers.ValidationError({'weight_grams': [_('Enter the weight in grams.')]})
        if attrs.get('kind') not in (PassportEntry.Kind.FED, PassportEntry.Kind.REFUSED):
            attrs['food'] = ''
        return attrs

    def get_recorded_by_role(self, entry):
        passport = self.context.get('passport') or entry.passport
        if entry.recorded_by_id and entry.recorded_by_id == passport.bred_by_id:
            return 'breeder'
        if entry.recorded_by_id and entry.recorded_by_id == passport.owner_id:
            return 'keeper'
        return 'previous_keeper'

    def get_can_delete(self, entry):
        # A keeper can take back their own lines, never the breeder's or an earlier keeper's: that's
        # what makes the history worth trusting.
        viewer = _viewer(self.context)
        passport = self.context.get('passport') or entry.passport
        return bool(viewer and passport.owner_id == viewer.pk and entry.recorded_by_id == viewer.pk)


class BatchEntrySerializer(PassportEntrySerializer):
    codes = serializers.ListField(child=serializers.CharField(max_length=12), min_length=1, max_length=100)

    class Meta(PassportEntrySerializer.Meta):
        fields = ['codes', 'kind', 'date', 'food', 'note']

    def validate_kind(self, value):
        # Weights differ animal by animal, so they're logged one at a time.
        if value == PassportEntry.Kind.WEIGHT:
            raise serializers.ValidationError(_('Log weights one animal at a time.'))
        return value


def _viewer(context):
    request = context.get('request')
    return request.user if request and request.user.is_authenticated else None


def _parent_summary(parent, viewer):
    if parent is None or not (parent.is_public or (viewer and parent.owner_id == viewer.pk)):
        return None
    return {'code': parent.code, 'name': parent.name, 'sex': parent.sex, 'genetics': parent.genetics}


class PassportSerializer(NoContactTextMixin, serializers.ModelSerializer):
    contact_free_fields = ('name', 'genetics', 'sire_note', 'dam_note', 'origin_note', 'care_notes')
    species = serializers.PrimaryKeyRelatedField(queryset=Species.objects.all(), required=False, allow_null=True)
    species_name = serializers.CharField(source='species.name', read_only=True, default=None)
    # Parents are written as passport codes and must be the keeper's own animals.
    sire = serializers.SlugRelatedField(slug_field='code', queryset=Passport.objects.all(), required=False, allow_null=True)
    dam = serializers.SlugRelatedField(slug_field='code', queryset=Passport.objects.all(), required=False, allow_null=True)
    sire_info = serializers.SerializerMethodField()
    dam_info = serializers.SerializerMethodField()
    listing = serializers.PrimaryKeyRelatedField(
        source='live_animal_post', queryset=LiveAnimalPost.objects.all(), required=False, allow_null=True,
    )
    # Which animal of a clutch listing this is (its id in the listing's `clutch`).
    clutch_animal = serializers.PrimaryKeyRelatedField(queryset=ClutchAnimal.objects.all(), required=False, allow_null=True)
    listing_info = serializers.SerializerMethodField()
    # Ticked by the person who hatched it, before it ever changes hands.
    i_bred_this = serializers.BooleanField(write_only=True, required=False)
    bred_by = serializers.SerializerMethodField()
    is_mine = serializers.SerializerMethodField()
    keepers = serializers.SerializerMethodField()
    last_fed = serializers.SerializerMethodField()
    entries = serializers.SerializerMethodField()
    entry_count = serializers.SerializerMethodField()
    offspring = serializers.SerializerMethodField()
    open_transfer = serializers.SerializerMethodField()
    # When the next meal or weighing is due, from the keeper's reminder rhythm (null when unset).
    feed_due = serializers.SerializerMethodField()
    weigh_due = serializers.SerializerMethodField()

    class Meta:
        model = Passport
        fields = [
            'code', 'name', 'species', 'species_name', 'sex', 'genetics', 'hatch_date',
            'sire', 'dam', 'sire_info', 'dam_info', 'sire_note', 'dam_note', 'origin_note', 'care_notes',
            'photo', 'listing', 'clutch_animal', 'listing_info', 'is_public', 'i_bred_this', 'bred_by', 'is_mine', 'keepers',
            'last_fed', 'entries', 'entry_count', 'offspring', 'open_transfer', 'created_at', 'updated_at',
            'feed_every_days', 'weigh_every_days', 'feed_due', 'weigh_due',
        ]
        read_only_fields = ['code', 'photo', 'created_at', 'updated_at']

    # --- reading ---------------------------------------------------------------------------------

    @property
    def _detail(self):
        return not self.context.get('compact')

    def get_sire_info(self, passport):
        return _parent_summary(passport.sire, _viewer(self.context))

    def get_dam_info(self, passport):
        return _parent_summary(passport.dam, _viewer(self.context))

    def get_listing_info(self, passport):
        post = passport.live_animal_post
        if post is None:
            return None
        viewer = _viewer(self.context)
        if post.account_id != (viewer.pk if viewer else None) and (post.is_hidden or post.species_id is None):
            return None
        animal = passport.clutch_animal
        return {
            'id': post.pk, 'title': post.title, 'status': post.status, 'path': f'/posts/{post.pk}',
            'clutch_animal': animal.label if animal else None,
        }

    def get_bred_by(self, passport):
        breeder = passport.bred_by
        if breeder is None or not breeder.is_active:
            return None
        return {'id': breeder.pk, 'username': breeder.username}

    def get_is_mine(self, passport):
        viewer = _viewer(self.context)
        return bool(viewer and passport.owner_id == viewer.pk)

    def get_keepers(self, passport):
        claimed = getattr(passport, 'claimed_transfers', None)
        if claimed is None:
            claimed = passport.transfers.filter(claimed_at__isnull=False).count()
        return claimed + 1

    def get_last_fed(self, passport):
        if hasattr(passport, 'last_fed_on'):
            return passport.last_fed_on
        entry = passport.entries.filter(kind=PassportEntry.Kind.FED).order_by('-date').first()
        return entry.date if entry else None

    def _keeper_only(self, passport, value):
        # The keeper's own routine: no business of the public page.
        return value if self.get_is_mine(passport) else None

    def get_feed_due(self, passport):
        return self._keeper_only(passport, reminders.feed_due(passport))

    def get_weigh_due(self, passport):
        return self._keeper_only(passport, reminders.weigh_due(passport))

    def to_representation(self, passport):
        data = super().to_representation(passport)
        if not self.get_is_mine(passport):
            data['feed_every_days'] = data['weigh_every_days'] = None
        return data

    def get_entries(self, passport):
        if not self._detail:
            return None
        context = {**self.context, 'passport': passport}
        return PassportEntrySerializer(passport.entries.all()[:ENTRY_LIMIT], many=True, context=context).data

    def get_entry_count(self, passport):
        return passport.entries.count() if self._detail else None

    def get_offspring(self, passport):
        if not self._detail:
            return None
        viewer = _viewer(self.context)
        visible = Q(is_public=True) | Q(owner_id=viewer.pk if viewer else None)
        children = Passport.objects.filter(Q(sire=passport) | Q(dam=passport)).filter(visible).order_by('-hatch_date', '-id')
        return [
            {'code': child.code, 'name': child.name, 'sex': child.sex, 'genetics': child.genetics, 'hatch_date': child.hatch_date}
            for child in children[:30]
        ]

    def get_open_transfer(self, passport):
        if not (self._detail and self.get_is_mine(passport)):
            return None
        transfer = passport.transfers.filter(claimed_at__isnull=True, expires_at__gt=timezone.now()).first()
        return {'token': transfer.token, 'expires_at': transfer.expires_at} if transfer else None

    # --- writing ---------------------------------------------------------------------------------

    def validate_hatch_date(self, value):
        return _not_in_future(value)

    def _check_parent(self, parent, wanted_not_sex, field):
        user = self.context['request'].user
        current = getattr(self.instance, field, None) if self.instance else None
        if parent is None or parent == current:
            return parent
        if parent.owner_id != user.pk:
            raise serializers.ValidationError(_('Pick one of your own animals as a parent.'))
        if self.instance is not None and parent.pk == self.instance.pk:
            raise serializers.ValidationError(_("An animal can't be its own parent."))
        if parent.sex == wanted_not_sex:
            message = _('The sire must be a male or unsexed animal.') if field == 'sire' else _('The dam must be a female or unsexed animal.')
            raise serializers.ValidationError(message)
        return parent

    def validate_sire(self, value):
        return self._check_parent(value, Passport.Sex.FEMALE, 'sire')

    def validate_dam(self, value):
        return self._check_parent(value, Passport.Sex.MALE, 'dam')

    def validate_listing(self, value):
        current = self.instance.live_animal_post if self.instance else None
        if value is not None and value != current and value.account_id != self.context['request'].user.pk:
            raise serializers.ValidationError(_('Pick one of your own listings.'))
        return value

    def validate(self, attrs):
        if attrs.get('sire') and attrs.get('sire') == attrs.get('dam'):
            raise serializers.ValidationError({'dam': [_('The sire and dam must be different animals.')]})
        current_post = self.instance.live_animal_post if self.instance else None
        post = attrs.get('live_animal_post', current_post)
        if 'clutch_animal' in attrs:
            animal = attrs['clutch_animal']
            if animal is not None and (post is None or animal.post_id != post.pk):
                raise serializers.ValidationError({'clutch_animal': [_('Pick one of the animals in the chosen listing.')]})
        elif self.instance is not None and post != current_post:
            # Moving the passport to another listing (or none) leaves the old listing's animal behind.
            attrs['clutch_animal'] = None
        return attrs

    def _apply_listing(self, attrs, passport=None):
        """A passport made from a listing borrows its cover photo (thumbnail first: it's lighter)."""
        post = attrs.get('live_animal_post')
        if post is not None and not (passport and passport.photo):
            attrs['photo'] = post.thumbnail or post.image or ''

    def create(self, validated_data):
        user = self.context['request'].user
        services.check_room_for(user)
        if validated_data.pop('i_bred_this', False):
            validated_data['bred_by'] = user
        self._apply_listing(validated_data)
        return Passport.objects.create(owner=user, **validated_data)

    def update(self, passport, validated_data):
        bred = validated_data.pop('i_bred_this', None)
        # Only the first keeper can claim (or drop) the breeder credit; after a sale it's fixed.
        if bred is not None and not services.has_changed_hands(passport):
            validated_data['bred_by'] = passport.owner if bred else None
        self._apply_listing(validated_data, passport)
        return super().update(passport, validated_data)


class ClutchSerializer(NoContactTextMixin, serializers.Serializer):
    contact_free_fields = ('name_prefix', 'sire_note', 'dam_note', 'care_notes')
    count = serializers.IntegerField(min_value=1, max_value=30)
    name_prefix = serializers.CharField(max_length=40, required=False, allow_blank=True)
    species = serializers.PrimaryKeyRelatedField(queryset=Species.objects.all(), required=False, allow_null=True)
    hatch_date = serializers.DateField(required=False, allow_null=True, validators=[_not_in_future])
    sire = serializers.SlugRelatedField(slug_field='code', queryset=Passport.objects.all(), required=False, allow_null=True)
    dam = serializers.SlugRelatedField(slug_field='code', queryset=Passport.objects.all(), required=False, allow_null=True)
    sire_note = serializers.CharField(max_length=120, required=False, allow_blank=True)
    dam_note = serializers.CharField(max_length=120, required=False, allow_blank=True)
    care_notes = serializers.CharField(max_length=2000, required=False, allow_blank=True)
    is_public = serializers.BooleanField(required=False, default=True)

    def _own(self, parent, wanted_not_sex, field):
        if parent is None:
            return parent
        if parent.owner_id != self.context['request'].user.pk:
            raise serializers.ValidationError(_('Pick one of your own animals as a parent.'))
        if parent.sex == wanted_not_sex:
            message = _('The sire must be a male or unsexed animal.') if field == 'sire' else _('The dam must be a female or unsexed animal.')
            raise serializers.ValidationError(message)
        return parent

    def validate_sire(self, value):
        return self._own(value, Passport.Sex.FEMALE, 'sire')

    def validate_dam(self, value):
        return self._own(value, Passport.Sex.MALE, 'dam')
