from django.contrib import admin

from .models import Expo


@admin.register(Expo)
class ExpoAdmin(admin.ModelAdmin):
    list_display = ('name_en', 'name_zh', 'starts_on', 'ends_on', 'city', 'is_published')
    list_filter = ('is_published',)
    search_fields = ('name_en', 'name_zh', 'venue')
