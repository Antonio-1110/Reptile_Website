from django.urls import include, path
from rest_framework.routers import DefaultRouter

from .views import PassportViewSet

router = DefaultRouter()
router.register(r'', PassportViewSet, basename='passport')

urlpatterns = [path('', include(router.urls))]
