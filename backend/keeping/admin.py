from django.contrib import admin

from .models import KeepingProfile, SetupItem


class SetupItemInline(admin.TabularInline):
    model = SetupItem
    extra = 0


@admin.register(KeepingProfile)
class KeepingProfileAdmin(admin.ModelAdmin):
    list_display = ['species', 'level', 'handling', 'space', 'diet', 'is_published']
    list_filter = ['level', 'space', 'diet', 'is_published']
    search_fields = ['species__name']
    raw_id_fields = ['species']
    inlines = [SetupItemInline]
