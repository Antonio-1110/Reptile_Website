from django.contrib import admin

from .models import WantedAd, WantedReply


class WantedReplyInline(admin.TabularInline):
    model = WantedReply
    extra = 0
    raw_id_fields = ['seller', 'live_animal_post', 'equipment_post']


@admin.register(WantedAd)
class WantedAdAdmin(admin.ModelAdmin):
    list_display = ['title', 'account', 'species', 'status', 'is_hidden', 'created_at']
    list_filter = ['status', 'is_hidden']
    search_fields = ['title', 'account__username']
    raw_id_fields = ['account', 'species']
    inlines = [WantedReplyInline]
