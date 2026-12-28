from django.contrib import admin

from .models import LostFoundPost, LostFoundReply, LostFoundWatch


class LostFoundReplyInline(admin.TabularInline):
    model = LostFoundReply
    extra = 0
    raw_id_fields = ['account']


@admin.register(LostFoundPost)
class LostFoundPostAdmin(admin.ModelAdmin):
    list_display = ['animal', 'kind', 'city', 'account', 'status', 'is_hidden', 'created_at']
    list_filter = ['kind', 'status', 'is_hidden', 'city']
    search_fields = ['animal', 'account__username']
    raw_id_fields = ['account', 'species']
    inlines = [LostFoundReplyInline]


@admin.register(LostFoundWatch)
class LostFoundWatchAdmin(admin.ModelAdmin):
    list_display = ['account', 'city']
    raw_id_fields = ['account']
