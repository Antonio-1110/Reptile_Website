from django.urls import include, path
from rest_framework.routers import SimpleRouter

from .views import BuyerReviewsView, DealViewSet, ExpoPickupViewSet, OfferViewSet, QuestionViewSet

router = SimpleRouter()
router.register(r'offers', OfferViewSet, basename='offer')
router.register(r'deals', DealViewSet, basename='deal')
router.register(r'questions', QuestionViewSet, basename='listing-question')
router.register(r'expo-pickups', ExpoPickupViewSet, basename='expo-pickup')

urlpatterns = [
    path('buyers/<int:pk>/reviews/', BuyerReviewsView.as_view(), name='buyer-reviews'),
    path('', include(router.urls)),
]
