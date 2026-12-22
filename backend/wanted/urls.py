from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import WantedAdViewSet

router = DefaultRouter()
router.register(r'', WantedAdViewSet, basename='wanted')

urlpatterns = [path('', include(router.urls))]
