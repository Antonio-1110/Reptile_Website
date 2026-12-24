from django.urls import path

from . import views

urlpatterns = [
    path('2fa/', views.TwoFactorStatus.as_view(), name='staff-2fa'),
    path('2fa/setup/', views.TwoFactorSetup.as_view(), name='staff-2fa-setup'),
    path('2fa/verify/', views.TwoFactorVerify.as_view(), name='staff-2fa-verify'),
    path('dashboard/', views.Dashboard.as_view(), name='staff-dashboard'),
    path('reports/', views.ReportQueue.as_view(), name='staff-reports'),
    path('reports/listings/<str:kind>/<int:pk>/', views.ModerateListing.as_view(), name='staff-moderate-listing'),
    path('reports/wanted/<int:pk>/', views.ModerateWantedAd.as_view(), name='staff-moderate-wanted'),
    path('reports/accounts/<int:pk>/dismiss/', views.DismissAccountReports.as_view(), name='staff-dismiss-account-reports'),
    path('listings/', views.ListingSearch.as_view(), name='staff-listings'),
    path('listings/<str:kind>/<int:pk>/<str:action>/', views.ListingAction.as_view(), name='staff-listing-action'),
    path('accounts/', views.AccountSearch.as_view(), name='staff-accounts'),
    path('accounts/<int:pk>/', views.AccountDetail.as_view(), name='staff-account'),
    path('accounts/<int:pk>/<str:action>/', views.AccountAction.as_view(), name='staff-account-action'),
    path('species-requests/', views.SpeciesRequestQueue.as_view(), name='staff-species-requests'),
    path('species-requests/<int:pk>/', views.SpeciesRequestDecision.as_view(), name='staff-species-request'),
    path('permits/', views.PermitQueue.as_view(), name='staff-permits'),
    path('permits/<int:pk>/', views.PermitDecision.as_view(), name='staff-permit'),
    path('applications/', views.ApplicationQueue.as_view(), name='staff-applications'),
    path('applications/<int:pk>/', views.ApplicationDecision.as_view(), name='staff-application'),
    path('money/', views.MoneyQueue.as_view(), name='staff-money'),
    path('money/<str:kind>/<int:pk>/<str:action>/', views.MoneyAction.as_view(), name='staff-money-action'),
    path('banner/', views.Banner.as_view(), name='staff-banner'),
    path('switches/', views.Switches.as_view(), name='staff-switches'),
    path('audit/', views.AuditLog.as_view(), name='staff-audit'),
    path('shill-flags/', views.ShillFlagQueue.as_view(), name='staff-shill-flags'),
    path('shill-flags/<int:pk>/', views.ShillFlagDecision.as_view(), name='staff-shill-flag'),
]
