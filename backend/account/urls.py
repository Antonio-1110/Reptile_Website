from django.urls import path

from applications.views import SellerApplicationView

from .views import AccountPlans, UserProfile

urlpatterns = [
    # The signed-in user's editable profile with post quota (the listing editor and settings use it),
    # and the public plan comparison.
    path('profile/', UserProfile.as_view(), name='profile'),
    path('plans/', AccountPlans.as_view(), name='account-plans'),
    # Asking staff for a Commercial or Pro plan (applications app).
    path('seller-application/', SellerApplicationView.as_view(), name='seller-application'),
]
