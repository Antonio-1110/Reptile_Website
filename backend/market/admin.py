from django.contrib import admin

from .models import ListingDayView, ListingEvent, SearchCondition, SearchDemand


class ReadOnlyAdmin(admin.ModelAdmin):
    """Recorded facts: staff can look, but nothing here is edited by hand."""

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(ListingEvent)
class ListingEventAdmin(ReadOnlyAdmin):
    list_display = ('happened_at', 'kind', 'listing_type', 'listing_id', 'species', 'price', 'sale_price', 'seller_kind')
    list_filter = ('kind', 'listing_type', 'seller_kind', 'backfilled', 'species')
    date_hierarchy = 'happened_at'
    list_select_related = ('species',)


@admin.register(ListingDayView)
class ListingDayViewAdmin(ReadOnlyAdmin):
    list_display = ('date', 'listing_type', 'listing_id', 'species', 'views')
    list_filter = ('listing_type', 'species')
    date_hierarchy = 'date'
    list_select_related = ('species',)


@admin.register(SearchCondition)
class SearchConditionAdmin(ReadOnlyAdmin):
    list_display = ('__str__', 'listing_type', 'species', 'created_at')
    list_filter = ('listing_type', ('species', admin.EmptyFieldListFilter))
    list_select_related = ('species',)


@admin.register(SearchDemand)
class SearchDemandAdmin(ReadOnlyAdmin):
    list_display = ('date', 'condition', 'kind', 'signed_in', 'rollup', 'results')
    list_filter = ('kind', 'signed_in', 'rollup')
    date_hierarchy = 'date'
    list_select_related = ('condition',)
    # The searcher hash means nothing to a person; showing it would only invite matching it up.
    exclude = ('searcher',)
