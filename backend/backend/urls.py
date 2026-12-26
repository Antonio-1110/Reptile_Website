"""
URL configuration for backend project.

The `urlpatterns` list routes URLs to views. For more information please see:
    https://docs.djangoproject.com/en/5.2/topics/http/urls/
Examples:
Function views
    1. Add an import:  from my_app import views
    2. Add a URL to urlpatterns:  path('', views.home, name='home')
Class-based views
    1. Add an import:  from other_app.views import Home
    2. Add a URL to urlpatterns:  path('', Home.as_view(), name='home')
Including another URLconf
    1. Import the include() function: from django.urls import include, path
    2. Add a URL to urlpatterns:  path('blog/', include('blog.urls'))
"""
from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.contrib.auth.views import LoginView
from django.urls import path, include

from account.views import SellerProfile, SellerReviews
from account.blocks import ReportSeller
from account.follows import FollowSeller
from staff.views import PublicBanner, PublicExpos
from auction import ecpay
from authentication.lockout import LockoutAdminAuthenticationForm, LockoutAuthenticationForm
from features.views import FeatureSwitches
from post.share import equipment_share, live_animal_share
from post.sitemap import sitemap
from vets.views import VetClinicList
from shop.share import shop_share
from shop.views import SellerByUsername

admin.site.login_form = LockoutAdminAuthenticationForm

urlpatterns = [
    path(settings.ADMIN_URL, admin.site.urls),
    # Every endpoint lives under /api/v1/: URL segments are plural, kebab-case nouns; JSON fields are snake_case.
    path('api/v1/auth/', include('authentication.urls')),
    path('api/v1/account/shop/', include('shop.urls')),
    path('api/v1/account/', include('account.urls')),
    path('api/v1/posts/', include('post.urls')),
    # Short shop links (reptilian.app/@name) find the seller by username (shop app).
    path('api/v1/sellers/by-username/<str:username>/', SellerByUsername.as_view(), name='seller-by-username'),
    path('api/v1/sellers/<int:pk>/', SellerProfile.as_view(), name='seller-profile'),
    path('api/v1/sellers/<int:pk>/reviews/', SellerReviews.as_view(), name='seller-reviews'),
    path('api/v1/sellers/<int:pk>/report/', ReportSeller.as_view(), name='seller-report'),
    path('api/v1/sellers/<int:pk>/follow/', FollowSeller.as_view(), name='seller-follow'),
    path('api/v1/auctions/', include('auction.urls')),
    path('api/v1/features/', FeatureSwitches.as_view(), name='features'),
    path('api/v1/alerts/', include('alerts.urls')),
    path('api/v1/genetics/', include('genetics.urls')),
    path('api/v1/wanted/', include('wanted.urls')),
    path('api/v1/', include('hatches.urls')),
    path('api/v1/passports/', include('passports.urls')),
    path('api/v1/', include('deals.urls')),
    path('api/v1/staff/', include('staff.urls')),
    path('api/v1/seller-tools/', include('sellertools.urls')),
    path('api/v1/keeping/', include('keeping.urls')),
    path('api/v1/', include('lostfound.urls')),
    path('api/v1/', include('boarding.urls')),
    path('api/v1/', include('feeders.urls')),
    path('api/v1/site/banner/', PublicBanner.as_view(), name='site-banner'),
    path('api/v1/site/expos/', PublicExpos.as_view(), name='site-expos'),
    path('api/v1/vet-clinics/', VetClinicList.as_view(), name='vet-clinics'),
    # Payment provider callbacks (form posts from ECPay, not part of the JSON API).
    path('payments/ecpay/notify/', ecpay.notify, name='ecpay-notify'),
    path('payments/ecpay/result/', ecpay.result, name='ecpay-result'),
    # The browsable API's session login, with the same lockout as the admin (listed first so it wins).
    path('api-auth/login/', LoginView.as_view(
        template_name='rest_framework/login.html', authentication_form=LockoutAuthenticationForm,
    ), name='api-login'),
    path('api-auth/', include('rest_framework.urls')),
    # Served at www.reptilian.app/sitemap.xml through a Vercel rewrite (see post/sitemap.py).
    path('sitemap.xml', sitemap, name='sitemap'),
    # Link previews for listings shared to LINE, at www.reptilian.app/s/… through a Vercel rewrite (post/share.py).
    path('s/posts/<int:pk>', live_animal_share, name='share-live-animal'),
    path('s/equipment/<int:pk>', equipment_share, name='share-equipment'),
    path('s/shops/<str:username>', shop_share, name='share-shop'),
]

# Uploaded listing photos in local development; in production they live on S3 (see STORAGES).
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
