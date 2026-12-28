from django.contrib import admin

from .models import RepeatOrder


@admin.register(RepeatOrder)
class RepeatOrderAdmin(admin.ModelAdmin):
    list_display = ['title', 'buyer', 'seller', 'every_days', 'next_due', 'status']
    list_filter = ['status']
    raw_id_fields = ['buyer', 'seller', 'equipment_post']
