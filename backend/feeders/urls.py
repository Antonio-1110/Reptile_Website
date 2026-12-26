from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import RepeatOrderViewSet

router = SimpleRouter()
router.register(r'repeat-orders', RepeatOrderViewSet, basename='repeat-order')

urlpatterns = [path('', include(router.urls))]
