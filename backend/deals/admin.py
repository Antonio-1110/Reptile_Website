from django.contrib import admin

from .models import BuyerReview, Deal, DealMessage, ListingQuestion, Offer


@admin.register(Offer)
class OfferAdmin(admin.ModelAdmin):
    list_display = ['title', 'buyer', 'seller', 'kind', 'amount', 'status', 'updated_at']
    list_filter = ['status', 'kind']
    search_fields = ['title', 'buyer__username', 'seller__username']
    raw_id_fields = ['buyer', 'seller', 'live_animal_post', 'equipment_post', 'clutch_animal']


class DealMessageInline(admin.TabularInline):
    model = DealMessage
    extra = 0
    raw_id_fields = ['author']


@admin.register(Deal)
class DealAdmin(admin.ModelAdmin):
    list_display = ['title', 'seller', 'buyer', 'price', 'status', 'reserved_until', 'completed_at']
    list_filter = ['status', 'cancel_reason']
    search_fields = ['title', 'buyer__username', 'seller__username']
    raw_id_fields = ['buyer', 'seller', 'offer', 'live_animal_post', 'equipment_post', 'clutch_animal',
                     'cancelled_by', 'meetup_proposed_by', 'meetup_expo']
    inlines = [DealMessageInline]


@admin.register(ListingQuestion)
class ListingQuestionAdmin(admin.ModelAdmin):
    list_display = ['question', 'asker', 'answered_at', 'is_hidden', 'created_at']
    list_filter = ['is_hidden']
    search_fields = ['question', 'answer', 'asker__username']
    raw_id_fields = ['asker', 'live_animal_post', 'equipment_post']


@admin.register(BuyerReview)
class BuyerReviewAdmin(admin.ModelAdmin):
    list_display = ['buyer', 'seller', 'rating', 'no_show', 'created_at']
    list_filter = ['no_show', 'rating']
    search_fields = ['buyer__username', 'seller__username', 'comment']
    raw_id_fields = ['buyer', 'seller']
