from django.contrib import admin

from .models import Passport, PassportEntry, PassportTransfer


class PassportEntryInline(admin.TabularInline):
    model = PassportEntry
    extra = 0
    raw_id_fields = ['recorded_by']


class PassportTransferInline(admin.TabularInline):
    model = PassportTransfer
    extra = 0
    fields = ['from_account', 'to_account', 'created_at', 'expires_at', 'claimed_at']
    readonly_fields = fields
    can_delete = False


@admin.register(Passport)
class PassportAdmin(admin.ModelAdmin):
    list_display = ['code', 'name', 'species', 'sex', 'owner', 'bred_by', 'is_public', 'created_at']
    list_filter = ['is_public', 'sex']
    search_fields = ['code', 'name', 'owner__username', 'bred_by__username']
    raw_id_fields = ['owner', 'bred_by', 'species', 'sire', 'dam', 'live_animal_post']
    readonly_fields = ['code']
    inlines = [PassportEntryInline, PassportTransferInline]
