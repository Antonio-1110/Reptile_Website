from django.db.models import Count, Max, Q
from django.shortcuts import get_object_or_404
from django.utils.translation import gettext as _
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import PermissionDenied, ValidationError
from rest_framework.response import Response

from . import family, services
from .models import CODE_ALPHABET, Passport, PassportEntry
from .serializers import BatchEntrySerializer, ClutchSerializer, PassportEntrySerializer, PassportSerializer


class IsKeeperOrReadOnly(permissions.BasePermission):
    def has_object_permission(self, request, view, obj):
        return request.method in permissions.SAFE_METHODS or obj.owner_id == request.user.id


class PassportViewSet(viewsets.ModelViewSet):
    """
    `/api/v1/passports/`: animal passports, by their code. The list is the signed-in keeper's own
    animals (with the last feeding date, for their feeding round); a passport's page is public unless
    its keeper turned that off. Only the keeper edits it or adds to its log.

    `clutch/` makes several siblings at once, `log/` adds one entry to many animals, `<code>/entries/`
    adds a log line, `<code>/transfer/` makes (POST) or cancels (DELETE) the hand-over link, and
    `claim/` previews (GET ?token=) or accepts (POST) one.
    """
    serializer_class = PassportSerializer
    permission_classes = [permissions.IsAuthenticatedOrReadOnly, IsKeeperOrReadOnly]
    lookup_field = 'code'
    lookup_value_regex = f'[{CODE_ALPHABET}{CODE_ALPHABET.lower()}]{{6,12}}'
    pagination_class = None

    def get_queryset(self):
        user = self.request.user
        queryset = Passport.objects.select_related(
            'species', 'bred_by', 'sire', 'dam', 'live_animal_post',
        ).annotate(
            claimed_transfers=Count('transfers', filter=Q(transfers__claimed_at__isnull=False), distinct=True),
            last_fed_on=Max('entries__date', filter=Q(entries__kind=PassportEntry.Kind.FED)),
            last_weighed_on=Max('entries__date', filter=Q(entries__kind=PassportEntry.Kind.WEIGHT)),
        )
        if self.action == 'list':
            return queryset.filter(owner=user).order_by('name', '-created_at') if user.is_authenticated else queryset.none()
        visible = Q(is_public=True, owner__is_active=True)
        if user.is_authenticated:
            visible |= Q(owner=user)
        return queryset.filter(visible)

    def get_serializer_context(self):
        context = super().get_serializer_context()
        if self.action == 'list':
            context['compact'] = True
        return context

    def list(self, request, *args, **kwargs):
        if not request.user.is_authenticated:
            raise PermissionDenied(_('Sign in to see your animals.'))
        return super().list(request, *args, **kwargs)

    def get_object(self):
        # Codes are printed in capitals, but people type them in however they like.
        self.kwargs[self.lookup_field] = self.kwargs[self.lookup_field].upper()
        return super().get_object()

    @action(detail=True, methods=['get'])
    def family(self, request, code=None):
        """The animal's family tree: parents, grandparents and great-grandparents, as far as recorded."""
        viewer = request.user if request.user.is_authenticated else None
        return Response(family.family_tree(self.get_object(), viewer))

    @action(detail=False, methods=['get'], permission_classes=[permissions.IsAuthenticated])
    def relatedness(self, request):
        """
        `?a=<code>&b=<code>`: how closely two animals are related, before pairing them. Both must be the
        keeper's own or public; the answer names only the shared ancestors the keeper may see.
        """
        codes = [(request.query_params.get(key) or '').strip().upper() for key in ('a', 'b')]
        if not all(codes):
            raise ValidationError({'detail': _('Pick two animals.')})
        if codes[0] == codes[1]:
            raise ValidationError({'detail': _('Pick two different animals.')})
        found = {p.code: p for p in self.get_queryset().filter(code__in=codes)}
        if len(found) < 2:
            raise ValidationError({'detail': _("We couldn't find one of those animals.")})
        a, b = found[codes[0]], found[codes[1]]
        value = family.kinship(a, b)
        ancestors, hidden = family.shared_ancestors(a, b, request.user)
        return Response({
            'coefficient': round(value, 4),
            'level': family.level(value),
            'relation': family.relation(a, b),
            'shared_ancestors': ancestors,
            'hidden_ancestors': hidden,
        })

    @action(detail=True, methods=['post'])
    def entries(self, request, code=None):
        passport = self.get_object()
        serializer = PassportEntrySerializer(data=request.data, context={'request': request, 'passport': passport})
        serializer.is_valid(raise_exception=True)
        serializer.save(passport=passport, recorded_by=request.user)
        return Response(serializer.data, status=status.HTTP_201_CREATED)

    @action(detail=True, methods=['delete'], url_path=r'entries/(?P<entry_id>\d+)', url_name='entry')
    def delete_entry(self, request, code=None, entry_id=None):
        passport = self.get_object()
        entry = get_object_or_404(passport.entries, pk=entry_id)
        if entry.recorded_by_id != request.user.pk:
            raise PermissionDenied(_("You can only delete lines you wrote. The breeder's and earlier keepers' records stay."))
        entry.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    @action(detail=True, methods=['post', 'delete'])
    def transfer(self, request, code=None):
        passport = self.get_object()
        if request.method == 'DELETE':
            services.cancel_transfer(passport, request.user)
            return Response(status=status.HTTP_204_NO_CONTENT)
        transfer = services.start_transfer(passport, request.user)
        return Response({'token': transfer.token, 'expires_at': transfer.expires_at}, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['post'], permission_classes=[permissions.IsAuthenticated])
    def clutch(self, request):
        serializer = ClutchSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        fields = dict(serializer.validated_data)
        count, prefix = fields.pop('count'), fields.pop('name_prefix', '').strip()
        passports = services.create_clutch(request.user, fields, count, prefix)
        data = PassportSerializer(passports, many=True, context={**self.get_serializer_context(), 'compact': True}).data
        return Response(data, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['post'], permission_classes=[permissions.IsAuthenticated])
    def log(self, request):
        serializer = BatchEntrySerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        fields = dict(serializer.validated_data)
        codes = [code.upper() for code in fields.pop('codes')]
        passports = services.log_for_many(request.user, codes, fields)
        return Response({'logged': len(passports)}, status=status.HTTP_201_CREATED)

    @action(detail=False, methods=['get', 'post'], permission_classes=[permissions.IsAuthenticated])
    def claim(self, request):
        token = request.query_params.get('token') if request.method == 'GET' else request.data.get('token')
        if not token:
            raise ValidationError({'token': [_('This hand-over link is incomplete.')]})
        if request.method == 'GET':
            transfer = services.open_transfer(token)
            passport = transfer.passport
            return Response({
                'code': passport.code, 'name': passport.name,
                'species_name': passport.species.name if passport.species else None,
                'sex': passport.sex, 'genetics': passport.genetics, 'hatch_date': passport.hatch_date,
                'from': passport.owner.username, 'is_mine': passport.owner_id == request.user.pk,
                'expires_at': transfer.expires_at,
            })
        passport = services.claim(token, request.user)
        return Response({'code': passport.code})
