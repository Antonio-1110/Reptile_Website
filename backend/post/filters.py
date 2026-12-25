from datetime import timedelta

import django_filters
from django.db.models import Exists, OuterRef, Q
from django.utils import timezone

from .models import ClutchAnimal, EquipmentPost, LiveAnimalPost


class CommaListFilter(django_filters.BaseInFilter, django_filters.CharFilter):
    """Accepts `?field=a,b,c` and matches any of the values."""


class NumberListFilter(django_filters.BaseInFilter, django_filters.NumberFilter):
    """Like CommaListFilter, for numeric fields: `?field=1,2`."""


def json_list_has_any(field, values):
    # JSONField `contains` isn't supported on SQLite, so match the quoted value in the stored JSON text.
    query = Q()
    for value in values:
        query |= Q(**{f'{field}__icontains': f'"{value}"'})
    return query


class ListingFilter(django_filters.FilterSet):
    """
    Filters shared by both listing types, backing the marketplace sidebar so the client can page
    through results instead of downloading every listing. List params take comma-separated values;
    each `*_exclude` param inverts its counterpart.
    """

    status = CommaListFilter(field_name='status', lookup_expr='in')
    seller = django_filters.NumberFilter(field_name='account')  # a seller's page lists their listings
    # Listings staff marked as a pick (staff page), for the home page's "Staff picks" row.
    staff_pick = django_filters.BooleanFilter(field_name='is_staff_pick')
    # `trades=true`: only listings whose seller would take a swap.
    trades = django_filters.BooleanFilter(field_name='open_to_trades')
    location = CommaListFilter(field_name='location', lookup_expr='in')
    location_exclude = CommaListFilter(field_name='location', lookup_expr='in', exclude=True)
    price_min = django_filters.NumberFilter(field_name='price', lookup_expr='gte')
    price_max = django_filters.NumberFilter(field_name='price', lookup_expr='lte')
    posted_days_min = django_filters.NumberFilter(method='filter_posted_days_min')
    posted_days_max = django_filters.NumberFilter(method='filter_posted_days_max')
    shipping = CommaListFilter(method='filter_json_any')
    shipping_exclude = CommaListFilter(method='filter_json_none')

    JSON_FIELDS = {'shipping': 'shipping_methods', 'shipping_exclude': 'shipping_methods'}

    def filter_json_any(self, queryset, name, values):
        return queryset.filter(json_list_has_any(self.JSON_FIELDS[name], values))

    def filter_json_none(self, queryset, name, values):
        return queryset.exclude(json_list_has_any(self.JSON_FIELDS[name], values))

    # `posted_days` in the API is whole days since creation, so "at least N days" means created
    # N or more days ago, and "at most N days" means created less than N + 1 days ago.
    def filter_posted_days_min(self, queryset, name, value):
        return queryset.filter(created_at__lte=timezone.now() - timedelta(days=float(value)))

    def filter_posted_days_max(self, queryset, name, value):
        return queryset.filter(created_at__gt=timezone.now() - timedelta(days=float(value) + 1))


class LiveAnimalPostFilter(ListingFilter):
    sex = CommaListFilter(method='filter_sex')
    life_stage = CommaListFilter(field_name='life_stage', lookup_expr='in')
    life_stage_exclude = CommaListFilter(field_name='life_stage', lookup_expr='in', exclude=True)
    # `species_name=Leopard Geckos,Ball Pythons`: any of these species (by catalog name, any case).
    species_name = CommaListFilter(method='filter_species_names')
    genes = django_filters.CharFilter(method='filter_genes')
    # `rehoming=true`: only free adoptions (the rehoming section); `false`: only animals for sale.
    rehoming = django_filters.BooleanFilter(field_name='is_rehoming')

    size_min = django_filters.NumberFilter(field_name='size_cm', lookup_expr='gte')
    size_max = django_filters.NumberFilter(field_name='size_cm', lookup_expr='lte')
    weight_min = django_filters.NumberFilter(field_name='weight_grams', lookup_expr='gte')
    weight_max = django_filters.NumberFilter(field_name='weight_grams', lookup_expr='lte')
    age_min = django_filters.NumberFilter(field_name='age_years', lookup_expr='gte')
    age_max = django_filters.NumberFilter(field_name='age_years', lookup_expr='lte')

    diets = CommaListFilter(method='filter_json_any')
    diets_exclude = CommaListFilter(method='filter_json_none')

    class Meta:
        model = LiveAnimalPost
        fields = ['species']

    JSON_FIELDS = {**ListingFilter.JSON_FIELDS, 'diets': 'diets', 'diets_exclude': 'diets'}

    def filter_species_names(self, queryset, name, values):
        query = Q()
        for value in filter(None, (part.strip() for part in values)):
            query |= Q(species__name__iexact=value)
        return queryset.filter(query) if query else queryset

    @staticmethod
    def _clutch_animals(**lookups):
        return ClutchAnimal.objects.filter(post=OuterRef('pk'), **lookups)

    def filter_sex(self, queryset, name, values):
        # A clutch listing matches by the animals still for sale, not by its own (unused) sex.
        values = [value for value in values if value]
        if not values:
            return queryset
        return queryset.filter(
            Q(sex__in=values) & ~Exists(self._clutch_animals())
            | Exists(self._clutch_animals(sex__in=values, status=ClutchAnimal.Status.AVAILABLE))
        )

    def filter_genes(self, queryset, name, value):
        # `genes=Pastel,Pied` → the listing (or, in a clutch, one animal still for sale) must carry
        # every one of the traits.
        genes = [part.strip() for part in value.split(',') if part.strip()]
        if not genes:
            return queryset
        from genetics.lookup import chinese_names_for
        own = Q()
        animal = self._clutch_animals(status=ClutchAnimal.Status.AVAILABLE)
        for gene in genes:
            # The gene's Chinese names count too: a seller may have typed 粉彩 for Pastel.
            any_name = Q(genetics__icontains=gene)
            for name in chinese_names_for(gene):
                any_name |= Q(genetics__icontains=name)
            own &= any_name
            animal = animal.filter(any_name)
        return queryset.filter(own | Exists(animal))


class EquipmentPostFilter(ListingFilter):
    category = CommaListFilter(field_name='category', lookup_expr='in')
    category_exclude = CommaListFilter(field_name='category', lookup_expr='in', exclude=True)
    # Condition codes: 0 not functional, 1 used, 2 new (EquipmentPost.ConditionChoices).
    condition = NumberListFilter(field_name='condition', lookup_expr='in')

    class Meta:
        model = EquipmentPost
        fields = []
