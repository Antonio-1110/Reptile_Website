from django.contrib import admin
from django.utils import timezone

from .models import VetClinic


@admin.register(VetClinic)
class VetClinicAdmin(admin.ModelAdmin):
    list_display = ('name_zh', 'city', 'phone', 'checked_on', 'is_published')
    list_filter = ('is_published', 'city')
    search_fields = ('name_zh', 'name_en', 'address')
    actions = ('mark_checked_today',)

    @admin.action(description='Mark selected clinics as checked today')
    def mark_checked_today(self, request, queryset):
        queryset.update(checked_on=timezone.localdate())
