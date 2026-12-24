from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.register(r'saved-replies', views.SavedReplyViewSet, basename='saved-reply')

urlpatterns = [
    path('away/', views.AwayMode.as_view(), name='seller-away'),
    path('sales/', views.SalesRecord.as_view(), name='seller-sales'),
    path('sales/download/', views.SalesDownload.as_view(), name='seller-sales-download'),
    path('', include(router.urls)),
]
