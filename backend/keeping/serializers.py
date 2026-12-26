from django.utils.translation import get_language
from rest_framework import serializers

from .models import KeepingProfile, SetupItem
from .quiz import CHOICES, FOODS


def _chinese():
    return (get_language() or '').lower().startswith('zh')


class SetupItemSerializer(serializers.ModelSerializer):
    item = serializers.SerializerMethodField()

    class Meta:
        model = SetupItem
        fields = ['category', 'item', 'cost_low', 'cost_high']

    def get_item(self, item):
        return item.item_zh if _chinese() and item.item_zh else item.item_en


class KeepingProfileSerializer(serializers.ModelSerializer):
    species = serializers.IntegerField(source='species_id', read_only=True)
    species_name = serializers.CharField(source='species.name', read_only=True)
    note = serializers.SerializerMethodField()
    setup_items = SetupItemSerializer(many=True, read_only=True)
    setup_low = serializers.SerializerMethodField()
    setup_high = serializers.SerializerMethodField()

    class Meta:
        model = KeepingProfile
        fields = [
            'species', 'species_name', 'level', 'handling', 'space', 'active', 'diet', 'lifespan_years',
            'adult_length_cm', 'food_per_year_low', 'food_per_year_high', 'note', 'setup_items', 'setup_low', 'setup_high',
        ]

    def get_note(self, profile):
        return profile.note_zh if _chinese() and profile.note_zh else profile.note_en

    def get_setup_low(self, profile):
        return sum(item.cost_low for item in profile.setup_items.all())

    def get_setup_high(self, profile):
        return sum(item.cost_high for item in profile.setup_items.all())


class QuizSerializer(serializers.Serializer):
    experience = serializers.ChoiceField(choices=CHOICES['experience'])
    space = serializers.ChoiceField(choices=CHOICES['space'])
    budget = serializers.ChoiceField(choices=CHOICES['budget'])
    handling = serializers.ChoiceField(choices=CHOICES['handling'])
    active = serializers.ChoiceField(choices=CHOICES['active'])
    years = serializers.ChoiceField(choices=CHOICES['years'])
    foods = serializers.ListField(child=serializers.ChoiceField(choices=FOODS), allow_empty=True, max_length=len(FOODS))
