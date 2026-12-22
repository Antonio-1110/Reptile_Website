from django.contrib import admin

from .models import Gene, GeneAlias


class GeneAliasInline(admin.TabularInline):
    model = GeneAlias
    extra = 1


@admin.register(Gene)
class GeneAdmin(admin.ModelAdmin):
    list_display = ('name', 'species', 'inheritance', 'super_form', 'allele_group')
    list_filter = ('species', 'inheritance')
    search_fields = ('name', 'aliases__name', 'species__name')
    inlines = [GeneAliasInline]
