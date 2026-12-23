from django.utils.translation import gettext as _
from rest_framework import permissions, status
from rest_framework.exceptions import NotFound
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from authentication.permissions import HasVerifiedEmail

from . import services
from .serializers import SellerApplicationSerializer


class SellerApplicationView(APIView):
    """
    GET: the signed-in account's latest seller application (404 if it never applied).
    POST: apply for a bigger plan ({plan: commercial|pro, shop_name, animals, links}); staff decide.
    """
    permission_classes = [permissions.IsAuthenticated, HasVerifiedEmail]
    throttle_classes = [ScopedRateThrottle]
    throttle_scope = 'email'  # every application emails staff

    def get_throttles(self):
        return [] if self.request.method == 'GET' else super().get_throttles()

    def get(self, request):
        application = request.user.seller_applications.first()
        if application is None:
            raise NotFound(_('You haven\'t applied for a seller plan.'))
        return Response(SellerApplicationSerializer(application).data)

    def post(self, request):
        serializer = SellerApplicationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        application = services.submit(request.user, **serializer.validated_data)
        return Response(SellerApplicationSerializer(application).data, status=status.HTTP_201_CREATED)
