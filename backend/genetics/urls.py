from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import GeneViewSet, PairingView

router = DefaultRouter()
router.register(r'genes', GeneViewSet, basename='gene')

urlpatterns = [
    path('pairing/', PairingView.as_view(), name='genetics-pairing'),
    path('', include(router.urls)),
]
