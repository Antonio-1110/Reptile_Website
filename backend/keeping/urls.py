from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import KeepingProfileViewSet, QuizView

router = SimpleRouter()
router.register(r'profiles', KeepingProfileViewSet, basename='keeping-profile')

urlpatterns = [
    path('quiz/', QuizView.as_view(), name='keeping-quiz'),
    path('', include(router.urls)),
]
