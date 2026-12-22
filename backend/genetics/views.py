from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from rest_framework import permissions, viewsets
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from post.models import Species

from . import pairing
from .models import Gene
from .serializers import GeneSerializer, PairingSerializer


class GeneViewSet(viewsets.ReadOnlyModelViewSet):
    """`/api/v1/genetics/genes/?species=<id>`: the gene catalog, for the editor and the calculator."""
    serializer_class = GeneSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = None

    def get_queryset(self):
        queryset = Gene.objects.prefetch_related('aliases')
        species = self.request.query_params.get('species')
        if species:
            if not species.isdigit():
                raise ValidationError({'species': [_('Choose a species.')]})
            queryset = queryset.filter(species_id=species)
        return queryset


class PairingView(APIView):
    """`POST /api/v1/genetics/pairing/`: offspring odds for two parents (genetics/pairing.py)."""
    permission_classes = [permissions.AllowAny]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'search_suggest'

    def post(self, request):
        serializer = PairingSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        species = get_object_or_404(Species, pk=data['species'])
        try:
            result = pairing.calculate(species, data['parent_a'], data['parent_b'])
        except pairing.PairingError as error:
            raise ValidationError({'detail': str(error)}) from error
        return Response(result)
