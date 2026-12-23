from django.urls import path

from .views import BreedingAnimalDetail, BreedingAnimalList, BreedingAnimalOrder, OwnShop, ShopBanner

# Under /api/v1/account/shop/: the signed-in seller's own shop page settings.
urlpatterns = [
    path('', OwnShop.as_view(), name='shop'),
    path('banner/', ShopBanner.as_view(), name='shop-banner'),
    path('animals/', BreedingAnimalList.as_view(), name='shop-animals'),
    path('animals/order/', BreedingAnimalOrder.as_view(), name='shop-animals-order'),
    path('animals/<int:pk>/', BreedingAnimalDetail.as_view(), name='shop-animal-detail'),
]
