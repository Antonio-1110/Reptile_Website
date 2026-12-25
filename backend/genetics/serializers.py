from rest_framework import serializers

from .models import Gene


class GeneSerializer(serializers.ModelSerializer):
    aliases = serializers.SlugRelatedField(many=True, read_only=True, slug_field='name')

    class Meta:
        model = Gene
        fields = [
            'id', 'species', 'name', 'name_zh', 'inheritance', 'super_form', 'super_form_zh', 'allele_group',
            'notes', 'notes_zh', 'aliases',
        ]


class ParentGeneSerializer(serializers.Serializer):
    gene = serializers.IntegerField()
    state = serializers.ChoiceField(choices=['visual', 'het', 'possible_het', 'single', 'super'])
    chance = serializers.FloatField(required=False, min_value=0.01, max_value=0.99)


class PairingSerializer(serializers.Serializer):
    species = serializers.IntegerField()
    parent_a = ParentGeneSerializer(many=True)
    parent_b = ParentGeneSerializer(many=True)
