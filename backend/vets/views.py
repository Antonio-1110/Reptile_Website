from rest_framework import permissions
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import VetClinic

FIELDS = ('id', 'name_zh', 'name_en', 'city', 'address', 'phone', 'website',
          'note_zh', 'note_en', 'source_url', 'checked_on')


class VetClinicList(APIView):
    """`GET /api/v1/vet-clinics/[?city=TPE]`: published clinics that treat reptiles, by city.

    The whole list is small (a few dozen clinics), so it isn't paginated and the page filters by city
    without another request; `?city=` is there for links and other callers.
    """
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        clinics = VetClinic.objects.filter(is_published=True)
        city = request.query_params.get('city')
        if city:
            clinics = clinics.filter(city=city)
        return Response(list(clinics.values(*FIELDS)[:500]))
