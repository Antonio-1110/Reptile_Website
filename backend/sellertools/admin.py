from django.contrib import admin

from .models import SavedReply


@admin.register(SavedReply)
class SavedReplyAdmin(admin.ModelAdmin):
    list_display = ('title', 'account', 'updated_at')
    search_fields = ('title', 'account__username')
    raw_id_fields = ('account',)
