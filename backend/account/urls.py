from django.urls import path

from applications.views import SellerApplicationView

from .blocks import BlockDetail, BlockList
from .follows import FollowingList
from .views import AccountPlans, PhoneSendCode, PhoneVerify, UserProfile

urlpatterns = [
    # The signed-in user's editable profile with post quota (the listing editor and settings use it),
    # and the public plan comparison.
    path('profile/', UserProfile.as_view(), name='profile'),
    path('plans/', AccountPlans.as_view(), name='account-plans'),
    # Asking staff for a Commercial or Pro plan (applications app).
    path('seller-application/', SellerApplicationView.as_view(), name='seller-application'),
    # Phone verification by text message (needed to bid on auctions).
    path('phone/send-code/', PhoneSendCode.as_view(), name='phone-send-code'),
    path('phone/verify/', PhoneVerify.as_view(), name='phone-verify'),
    # Accounts the user has blocked (account/blocks.py).
    path('blocks/', BlockList.as_view(), name='account-blocks'),
    path('blocks/<int:pk>/', BlockDetail.as_view(), name='account-block'),
    # Sellers the user follows (account/follows.py).
    path('following/', FollowingList.as_view(), name='account-following'),
]
