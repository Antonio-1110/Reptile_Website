"""Blocking and reporting other accounts (trust and safety)."""
from django.db import IntegrityError, transaction
from django.utils.translation import gettext as _
from rest_framework import permissions, serializers, status
from rest_framework.generics import get_object_or_404
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from authentication.permissions import HasVerifiedEmail
from post import moderation
from post.models import Report

from .models import Account, Block


class BlockSerializer(serializers.ModelSerializer):
    username = serializers.CharField(source='blocked.username', read_only=True)

    class Meta:
        model = Block
        fields = ['id', 'blocked', 'username', 'created_at']
        read_only_fields = ['id', 'username', 'created_at']


class BlockList(APIView):
    """`/api/v1/account/blocks/`: the accounts the signed-in user has blocked; POST {blocked: id} to block."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        blocks = Block.objects.filter(blocker=request.user).select_related('blocked').order_by('-created_at')
        return Response(BlockSerializer(blocks, many=True).data)

    def post(self, request):
        target = get_object_or_404(Account, pk=request.data.get('blocked'), is_active=True)
        if target.pk == request.user.pk:
            return Response({'detail': _("You can't block yourself.")}, status=status.HTTP_400_BAD_REQUEST)
        try:
            with transaction.atomic():
                block = Block.objects.create(blocker=request.user, blocked=target)
        except IntegrityError:
            block = Block.objects.get(blocker=request.user, blocked=target)
        return Response(BlockSerializer(block).data, status=status.HTTP_201_CREATED)


class BlockDetail(APIView):
    permission_classes = [permissions.IsAuthenticated]

    def delete(self, request, pk):
        get_object_or_404(Block, pk=pk, blocker=request.user).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class ReportSeller(APIView):
    """`POST /api/v1/sellers/<id>/report/`: flag an account (not a single listing) for staff review."""
    permission_classes = [permissions.IsAuthenticated, HasVerifiedEmail]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'report'

    def post(self, request, pk):
        target = get_object_or_404(Account, pk=pk, is_active=True)
        if target.pk == request.user.pk:
            return Response({'detail': _("You can't report yourself.")}, status=status.HTTP_400_BAD_REQUEST)
        reason, details = moderation.read_report(request.data)
        if not Report.objects.filter(reporter=request.user, reported_account=target, status=Report.Status.PENDING).exists():
            Report.objects.create(reporter=request.user, reported_account=target, reason=reason, details=details)
        return Response({'detail': _("Thanks — we've received your report and our team will look into it.")})
