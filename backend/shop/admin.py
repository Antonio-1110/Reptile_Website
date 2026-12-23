from django.contrib import admin

from .models import BreedingAnimal, Shop


# Staff can clear a story or banner someone reported (delete the shop row, or edit it).
@admin.register(Shop)
class ShopAdmin(admin.ModelAdmin):
    list_display = ('account', 'updated_at')
    search_fields = ('account__username',)
    list_select_related = ('account',)
    raw_id_fields = ('account',)


@admin.register(BreedingAnimal)
class BreedingAnimalAdmin(admin.ModelAdmin):
    list_display = ('name', 'account', 'species', 'morph', 'sex')
    search_fields = ('name', 'account__username', 'species', 'morph')
    list_select_related = ('account',)
    raw_id_fields = ('account',)
