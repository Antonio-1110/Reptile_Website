from rest_framework import serializers

from .models import SellerApplication


class SellerApplicationSerializer(serializers.ModelSerializer):
    """The applicant's own application. Who decided it stays internal."""

    class Meta:
        model = SellerApplication
        fields = ['id', 'plan', 'shop_name', 'animals', 'links', 'status', 'decline_reason', 'created_at', 'decided_at']
        read_only_fields = ['id', 'status', 'decline_reason', 'created_at', 'decided_at']
