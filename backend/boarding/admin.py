from django.contrib import admin

from .models import BoardingOffer, BoardingRequest


@admin.register(BoardingOffer)
class BoardingOfferAdmin(admin.ModelAdmin):
    list_display = ['account', 'city', 'care_at', 'is_active', 'is_hidden', 'updated_at']
    list_filter = ['is_active', 'is_hidden', 'city']
    search_fields = ['account__username']
    raw_id_fields = ['account']


@admin.register(BoardingRequest)
class BoardingRequestAdmin(admin.ModelAdmin):
    list_display = ['offer', 'owner', 'start_date', 'end_date', 'status']
    list_filter = ['status']
    raw_id_fields = ['offer', 'owner']
