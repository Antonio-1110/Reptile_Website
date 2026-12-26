from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import BoardingOfferViewSet, BoardingRequestViewSet

router = SimpleRouter()
router.register(r'boarding-offers', BoardingOfferViewSet, basename='boarding-offer')
router.register(r'boarding-requests', BoardingRequestViewSet, basename='boarding-request')

urlpatterns = [path('', include(router.urls))]
