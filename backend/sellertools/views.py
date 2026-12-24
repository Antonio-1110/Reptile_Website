"""
Seller tools (/api/v1/seller-tools/): saved replies, away mode and the sales record. Everything here
is the signed-in seller's own, so there is no object a stranger can read.
"""
from django.http import HttpResponse
from django.utils import timezone
from rest_framework import permissions, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from . import sales
from .models import SavedReply
from .serializers import AwaySerializer, SavedReplySerializer


class SavedReplyViewSet(viewsets.ModelViewSet):
    serializer_class = SavedReplySerializer
    permission_classes = [permissions.IsAuthenticated]
    pagination_class = None

    def get_queryset(self):
        return SavedReply.objects.filter(account=self.request.user)

    def perform_create(self, serializer):
        serializer.save(account=self.request.user)


class AwayMode(APIView):
    """GET the seller's away mode; PUT {away, away_until, away_message} to turn it on or off."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        return Response(AwaySerializer(request.user).data)

    def put(self, request):
        serializer = AwaySerializer(request.user, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save(away=serializer.validated_data.get('away', request.user.is_away))
        return Response(AwaySerializer(request.user).data)


class SalesRecord(APIView):
    """The seller's sold listings and animals, newest first, with totals (sellertools/sales.py)."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        rows = sales.rows_for(request.user)
        return Response({'summary': sales.summary(rows), 'results': rows})


class SalesDownload(APIView):
    """The same record as a CSV spreadsheet download."""
    permission_classes = [permissions.IsAuthenticated]

    def get(self, request):
        content = sales.as_csv(sales.rows_for(request.user))
        response = HttpResponse(content, content_type='text/csv; charset=utf-8')
        filename = f'reptilian-sales-{timezone.localdate().isoformat()}.csv'
        response['Content-Disposition'] = f'attachment; filename="{filename}"'
        response['Cache-Control'] = 'private, no-store'
        return response
