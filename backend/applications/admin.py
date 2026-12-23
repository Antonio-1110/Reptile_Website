from django.contrib import admin, messages

from . import services
from .models import SellerApplication


@admin.register(SellerApplication)
class SellerApplicationAdmin(admin.ModelAdmin):
    """
    The review queue. Approving grants the plan (the same fields as editing the account by hand) and
    alerts the seller; to decline with a reason, type it on the application, save, then use the action.
    """
    list_display = ('account', 'plan', 'shop_name', 'status', 'created_at', 'decided_at')
    list_filter = ('status', 'plan')
    search_fields = ('account__username', 'account__email', 'shop_name')
    list_select_related = ('account',)
    readonly_fields = ('account', 'plan', 'shop_name', 'animals', 'links', 'status', 'created_at', 'decided_at', 'decided_by')
    fields = readonly_fields[:6] + ('decline_reason',) + readonly_fields[6:]
    actions = ['approve', 'decline']

    def has_add_permission(self, request):
        return False

    @admin.action(description='Approve: grant the plan and tell the seller')
    def approve(self, request, queryset):
        done = sum(services.approve(application, request.user) for application in queryset)
        self.message_user(request, f'Approved {done} application(s).', messages.SUCCESS)

    @admin.action(description='Decline: tell the seller (with the reason typed on the application)')
    def decline(self, request, queryset):
        done = sum(services.decline(application, request.user) for application in queryset)
        self.message_user(request, f'Declined {done} application(s).', messages.SUCCESS)
