from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import HatchPlanViewSet, WaitlistSpotViewSet

router = SimpleRouter()
router.register(r'hatch-plans', HatchPlanViewSet, basename='hatch-plan')
router.register(r'waitlist-spots', WaitlistSpotViewSet, basename='waitlist-spot')

urlpatterns = [path('', include(router.urls))]
