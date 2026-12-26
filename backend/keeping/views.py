from django.db.models import Count
from rest_framework import permissions, viewsets
from rest_framework.response import Response
from rest_framework.views import APIView

from post.models import LiveAnimalPost

from . import quiz
from .models import KeepingProfile
from .serializers import KeepingProfileSerializer, QuizSerializer


def for_sale_counts(species_ids):
    """How many published live-animal listings are for sale now, per species."""
    rows = (LiveAnimalPost.objects.filter(LiveAnimalPost.PUBLISHED, species_id__in=species_ids, status=LiveAnimalPost.Status.AVAILABLE)
            .values('species_id').annotate(count=Count('id')))
    return {row['species_id']: row['count'] for row in rows}


class KeepingProfileViewSet(viewsets.ReadOnlyModelViewSet):
    """
    `/api/v1/keeping/profiles/`: what keeping each species takes, with the cost of a first setup (by
    equipment category) and a year of food, in NT$. `profiles/<species id>/` is one species, which the
    listing page uses for its "Full setup cost" box.
    """
    serializer_class = KeepingProfileSerializer
    permission_classes = [permissions.AllowAny]
    pagination_class = None
    lookup_field = 'species'
    lookup_url_kwarg = 'pk'

    def get_queryset(self):
        return KeepingProfile.objects.filter(is_published=True).select_related('species').prefetch_related('setup_items')


class QuizView(APIView):
    """`POST /api/v1/keeping/quiz/`: the newcomer's answers in, the best-suited species out."""
    permission_classes = [permissions.AllowAny]

    def post(self, request):
        data = QuizSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        matches = quiz.rank(data.validated_data)
        counts = for_sale_counts([profile.species_id for _points, profile, *_rest in matches])
        context = {'request': request}
        return Response({'results': [
            {
                **KeepingProfileSerializer(profile, context=context).data,
                'score': max(points, 0),
                'reasons': reasons,
                'for_sale': counts.get(profile.species_id, 0),
            }
            for points, profile, reasons, _low, _high in matches
        ]})
