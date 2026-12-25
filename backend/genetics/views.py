from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from post.models import Species

from . import pairing
from .models import Gene, GeneNameSuggestion
from .serializers import GeneNameSuggestionSerializer, GeneSerializer, PairingSerializer


class GeneViewSet(viewsets.ReadOnlyModelViewSet):
    """`/api/v1/genetics/genes/?species=<id>`: the gene catalog, for the editor and the calculator."""
    serializer_class = GeneSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = None
    throttle_scope = None  # set per action (name suggestions)

    def get_queryset(self):
        queryset = Gene.objects.prefetch_related('aliases')
        species = self.request.query_params.get('species')
        if species:
            if not species.isdigit():
                raise ValidationError({'species': [_('Choose a species.')]})
            queryset = queryset.filter(species_id=species)
        return queryset

    @action(detail=True, methods=['post'], url_path='name-suggestions', url_name='name-suggestions',
            permission_classes=[permissions.IsAuthenticated], throttle_classes=[ScopedRateThrottle], throttle_scope='report')
    def name_suggestions(self, request, pk=None):
        """`POST …/genes/<id>/name-suggestions/`: a keeper suggests a better Chinese name; staff review it."""
        gene = self.get_object()
        serializer = GeneNameSuggestionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        # Sending again replaces the keeper's open suggestion for the gene rather than piling up.
        suggestion, _created = GeneNameSuggestion.objects.update_or_create(
            gene=gene, account=request.user, status=GeneNameSuggestion.Status.NEW,
            defaults={**serializer.validated_data, 'shown_name': gene.name_zh},
        )
        return Response(GeneNameSuggestionSerializer(suggestion).data, status=status.HTTP_201_CREATED)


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
