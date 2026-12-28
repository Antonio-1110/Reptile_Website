from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import LostFoundViewSet, LostFoundWatchView

router = SimpleRouter()
router.register(r'lost-found', LostFoundViewSet, basename='lost-found')

urlpatterns = [
    path('lost-found-watches/', LostFoundWatchView.as_view(), name='lost-found-watches'),
    path('', include(router.urls)),
]
