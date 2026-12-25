from django.contrib import admin, messages

from .models import Gene, GeneAlias, GeneNameSuggestion


class GeneAliasInline(admin.TabularInline):
    model = GeneAlias
    extra = 1


@admin.register(Gene)
class GeneAdmin(admin.ModelAdmin):
    list_display = ('name', 'name_zh', 'species', 'inheritance', 'super_form', 'allele_group')
    list_filter = ('species', 'inheritance')
    search_fields = ('name', 'name_zh', 'aliases__name', 'species__name')
    inlines = [GeneAliasInline]


@admin.register(GeneNameSuggestion)
class GeneNameSuggestionAdmin(admin.ModelAdmin):
    """Keepers' suggestions for Chinese gene names, sent from the pairing calculator."""
    list_display = ('gene', 'gene_species', 'shown_name', 'suggested_name', 'note', 'status', 'created_at')
    list_filter = ('status', 'gene__species')
    search_fields = ('gene__name', 'suggested_name', 'note')
    readonly_fields = ('gene', 'account', 'shown_name', 'suggested_name', 'note', 'created_at')
    actions = ['use_name', 'dismiss']

    @admin.display(description='Species')
    def gene_species(self, obj):
        return obj.gene.species

    @admin.action(description="Use the suggested name as the gene's Chinese name")
    def use_name(self, request, queryset):
        used = 0
        for suggestion in queryset.select_related('gene'):
            gene = suggestion.gene
            if gene.name_zh != suggestion.suggested_name:
                gene.name_zh = suggestion.suggested_name
                gene.save(update_fields=['name_zh'])  # the save signal reindexes the species' listings
            suggestion.status = GeneNameSuggestion.Status.USED
            suggestion.save(update_fields=['status'])
            used += 1
        self.message_user(request, f'{used} name(s) used.', messages.SUCCESS)

    @admin.action(description='Dismiss')
    def dismiss(self, request, queryset):
        count = queryset.update(status=GeneNameSuggestion.Status.DISMISSED)
        self.message_user(request, f'{count} suggestion(s) dismissed.', messages.SUCCESS)
