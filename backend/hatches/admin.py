from django.contrib import admin

from .models import HatchPlan, WaitlistSpot


class WaitlistSpotInline(admin.TabularInline):
    model = WaitlistSpot
    extra = 0
    raw_id_fields = ['account', 'live_animal_post']


@admin.register(HatchPlan)
class HatchPlanAdmin(admin.ModelAdmin):
    list_display = ['title', 'account', 'species', 'status', 'expected_hatch', 'is_hidden', 'created_at']
    list_filter = ['status', 'is_hidden']
    search_fields = ['title', 'account__username', 'female', 'male']
    raw_id_fields = ['account', 'species']
    inlines = [WaitlistSpotInline]
