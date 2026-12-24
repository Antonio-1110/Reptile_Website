"""
The staff page's API (/api/v1/staff/). Every endpoint needs a staff account that has confirmed its
sign-in code (staff/permissions.py), and every change is written to the audit log (staff/services.py).
"""
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Count, Q
from django.db.models.functions import TruncDate
from django.shortcuts import get_object_or_404
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework import permissions, serializers, status
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView

from account.models import Account
from applications import services as applications
from applications.models import SellerApplication
from auction import orders as auction_orders
from auction import services as auction_services
from auction.models import BiddingStrike, BuyNowPurchase, Deposit, Incident, Order
from features import switches
from post import protected
from post import species as species_catalog
from post.models import ContactRequest, EquipmentPost, LiveAnimalPost, Report, Species, SpeciesRequest

from . import services, totp
from .models import Expo, SiteBanner, StaffAction, StaffTwoFactor
from .permissions import IsStaff, IsStaffWithSession, issue_session

LISTING_MODELS = {'live_animal': LiveAnimalPost, 'equipment': EquipmentPost}
PAGE_SIZE = 50


def _listing(kind, pk):
    if kind not in LISTING_MODELS:
        raise ValidationError({'type': [_('Unknown listing type.')]})
    return get_object_or_404(LISTING_MODELS[kind].objects.select_related('account'), pk=pk)


def _listing_kind(post):
    return 'live_animal' if isinstance(post, LiveAnimalPost) else 'equipment'


def _listing_row(post):
    return {
        'type': _listing_kind(post),
        'id': post.pk,
        'title': post.title,
        'image': post.thumbnail or post.image,
        'price': str(post.price) if post.price is not None else None,
        'status': post.status,
        'is_hidden': post.is_hidden,
        'is_staff_pick': post.is_staff_pick,
        'seller': {'id': post.account_id, 'username': post.account.username, 'is_active': post.account.is_active},
        'created_at': post.created_at,
    }


def _reason(request):
    return str(request.data.get('reason', '')).strip()[:1000]


class StaffView(APIView):
    permission_classes = [IsStaffWithSession]


# --- Two-step sign-in ------------------------------------------------------------------------------

class TwoFactorStatus(APIView):
    """Whether the staff member has an authenticator set up, and whether codes are required at all."""
    permission_classes = [IsStaff]

    def get(self, request):
        record = StaffTwoFactor.objects.filter(account=request.user).first()
        return Response({'required': settings.STAFF_REQUIRE_2FA, 'set_up': bool(record and record.confirmed_at)})


class TwoFactorSetup(APIView):
    """Start (or restart, before it's confirmed) authenticator setup: returns the secret to scan."""
    permission_classes = [IsStaff]

    def post(self, request):
        record, _created = StaffTwoFactor.objects.get_or_create(account=request.user, defaults={'secret': totp.new_secret()})
        if record.confirmed_at:
            raise ValidationError({'detail': _('Your authenticator is already set up.')})
        record.secret = totp.new_secret()
        record.save(update_fields=['secret'])
        return Response({'secret': record.secret, 'uri': totp.provisioning_uri(record.secret, request.user.username)})


class TwoFactorVerify(APIView):
    """Check a code (confirming setup the first time) and start a staff session."""
    permission_classes = [IsStaff]
    throttle_scope = 'auth'

    def get_throttles(self):
        from rest_framework.throttling import ScopedRateThrottle
        return [ScopedRateThrottle()]

    def post(self, request):
        with transaction.atomic():
            record = StaffTwoFactor.objects.select_for_update().filter(account=request.user).first()
            if record is None:
                raise ValidationError({'detail': _('Set up an authenticator app first.')})
            step = totp.verify(record.secret, request.data.get('code', ''), after_step=record.last_step)
            if step is None:
                raise ValidationError({'code': [_('That code is wrong or has expired. Try the newest one.')]})
            record.last_step = step
            first_time = record.confirmed_at is None
            if first_time:
                record.confirmed_at = timezone.now()
            record.save(update_fields=['last_step', 'confirmed_at'])
        if first_time:
            services.log(request.user, 'staff.2fa_setup', f'{request.user.username} set up two-step sign-in', request.user)
        return Response({'session': issue_session(request.user), 'hours': settings.STAFF_SESSION_HOURS})


# --- Dashboard -------------------------------------------------------------------------------------

class Dashboard(StaffView):
    def get(self, request):
        now = timezone.now()
        today = now - timedelta(days=1)
        week = now - timedelta(days=7)
        month = now - timedelta(days=30)

        def per_day(queryset, field='created_at'):
            rows = queryset.filter(**{f'{field}__gte': month}).annotate(day=TruncDate(field)).values('day').annotate(count=Count('pk')).order_by('day')
            return [{'day': row['day'], 'count': row['count']} for row in rows]

        accounts = Account.objects.filter(is_staff=False)
        listings = [LiveAnimalPost.objects, EquipmentPost.objects]
        listing_days = {}
        for model in (LiveAnimalPost, EquipmentPost):
            for row in per_day(model.objects.all()):
                listing_days[row['day']] = listing_days.get(row['day'], 0) + row['count']
        return Response({
            'accounts': {
                'total': accounts.count(),
                'new_today': accounts.filter(created_at__gte=today).count(),
                'new_week': accounts.filter(created_at__gte=week).count(),
                'commercial': accounts.filter(account_type=Account.AccountType.COMMERCIAL).count(),
                'suspended': accounts.filter(suspended_at__isnull=False).count(),
            },
            'listings': {
                'for_sale': sum(m.filter(is_hidden=False).exclude(status__in=['sold', 'expired']).count() for m in listings),
                'new_today': sum(m.filter(created_at__gte=today).count() for m in listings),
                'new_week': sum(m.filter(created_at__gte=week).count() for m in listings),
                'hidden': sum(m.filter(is_hidden=True).count() for m in listings),
            },
            'inquiries_week': ContactRequest.objects.filter(created_at__gte=week).count(),
            'queues': {
                'reports': Report.objects.filter(status=Report.Status.PENDING).count(),
                'species_requests': SpeciesRequest.objects.filter(status=SpeciesRequest.Status.PENDING).count(),
                'permits': LiveAnimalPost.objects.filter(permit_status=LiveAnimalPost.PermitStatus.PENDING).count(),
                'applications': SellerApplication.objects.filter(status=SellerApplication.Status.PENDING).count(),
                'payments': Deposit.objects.filter(status=Deposit.Status.PENDING).count()
                + BuyNowPurchase.objects.filter(status=BuyNowPurchase.Status.PENDING).count()
                + Order.objects.filter(balance_status=Order.BalanceStatus.PENDING).count(),
                'payouts': Order.objects.filter(status=Order.Status.COMPLETED, paid_out_at__isnull=True).count(),
                'disputes': Order.objects.filter(status=Order.Status.DISPUTED).count(),
                'shill_flags': _open_shill_flags().count(),
            },
            'series': {
                'accounts': per_day(accounts),
                'listings': [{'day': day, 'count': count} for day, count in sorted(listing_days.items())],
            },
        })


def _open_shill_flags():
    from auction.models import ShillFlag
    return ShillFlag.objects.filter(status=ShillFlag.Status.OPEN)


# --- Moderation ------------------------------------------------------------------------------------

class ReportQueue(StaffView):
    """Pending reports, one row per reported listing or account, most reported first."""

    def get(self, request):
        pending = Report.objects.filter(status=Report.Status.PENDING).select_related(
            'reporter', 'live_animal_post__account', 'equipment_post__account', 'reported_account', 'wanted_ad__account',
        ).order_by('created_at')
        rows = {}
        for report in pending:
            target = report.post or report.reported_account or report.wanted_ad
            if target is None:
                continue
            key = (target._meta.label_lower, target.pk)
            if key not in rows:
                if report.post is not None:
                    row = {'kind': 'listing', 'listing': _listing_row(report.post)}
                elif report.wanted_ad is not None:
                    ad = report.wanted_ad
                    row = {'kind': 'wanted', 'wanted': {
                        'id': ad.pk, 'title': ad.title, 'description': ad.description,
                        'buyer': ad.account.username, 'buyer_id': ad.account_id, 'is_hidden': ad.is_hidden,
                    }}
                else:
                    account = report.reported_account
                    row = {'kind': 'account', 'account': {'id': account.pk, 'username': account.username, 'is_active': account.is_active}}
                rows[key] = {**row, 'reports': [], 'first_reported_at': report.created_at}
            rows[key]['reports'].append({
                'id': report.pk,
                'reporter': report.reporter.username,
                'reason': report.reason,
                'details': report.details,
                'created_at': report.created_at,
            })
        ordered = sorted(rows.values(), key=lambda row: (-len({r['reporter'] for r in row['reports']}), row['first_reported_at']))
        return Response(ordered)


class ModerateListing(StaffView):
    def post(self, request, kind, pk):
        post = _listing(kind, pk)
        services.moderate_listing(post, request.data.get('decision'), request.user, _reason(request))
        return Response(_listing_row(post))


class ModerateWantedAd(StaffView):
    def post(self, request, pk):
        from wanted.models import WantedAd
        ad = get_object_or_404(WantedAd.objects.select_related('account'), pk=pk)
        services.moderate_wanted_ad(ad, request.data.get('decision'), request.user, _reason(request))
        return Response({'id': ad.pk, 'is_hidden': ad.is_hidden})


class DismissAccountReports(StaffView):
    def post(self, request, pk):
        account = get_object_or_404(Account, pk=pk)
        from post import moderation
        count = moderation.review_reports(Report.objects.filter(reported_account=account), Report.Status.DISMISSED, request.user, _reason(request))
        services.log(request.user, 'account.dismiss_reports', f'Dismissed {count} report(s) about {account.username}', account, _reason(request))
        return Response({'dismissed': count})


# --- Listings --------------------------------------------------------------------------------------

class ListingSearch(StaffView):
    """Any listing, hidden ones included: `?q=` title or seller, `?type=`, `?hidden=1`, `?picks=1`."""

    def get(self, request):
        q = request.query_params.get('q', '').strip()
        kinds = [request.query_params['type']] if request.query_params.get('type') in LISTING_MODELS else list(LISTING_MODELS)
        results = []
        for kind in kinds:
            queryset = LISTING_MODELS[kind].objects.select_related('account').order_by('-created_at')
            if q:
                queryset = queryset.filter(Q(title__icontains=q) | Q(account__username__icontains=q) | Q(pk=int(q) if q.isdigit() else -1))
            if request.query_params.get('hidden') == '1':
                queryset = queryset.filter(is_hidden=True)
            if request.query_params.get('picks') == '1':
                queryset = queryset.filter(is_staff_pick=True)
            results += [_listing_row(post) for post in queryset[:PAGE_SIZE]]
        results.sort(key=lambda row: row['created_at'], reverse=True)
        return Response(results[:PAGE_SIZE])


class ListingAction(StaffView):
    ACTIONS = {'hide', 'unhide', 'pick', 'unpick'}

    def post(self, request, kind, pk, action):
        if action not in self.ACTIONS:
            raise ValidationError({'detail': _('Unknown action.')})
        post = _listing(kind, pk)
        if action in ('hide', 'unhide'):
            services.set_listing_hidden(post, action == 'hide', request.user, _reason(request))
        else:
            services.set_staff_pick(post, action == 'pick', request.user)
        return Response(_listing_row(post))


# --- Accounts --------------------------------------------------------------------------------------

def _account_row(account):
    return {
        'id': account.pk,
        'username': account.username,
        'email': account.email,
        'plan': account.plan,
        'verified_seller': account.verified_seller,
        'is_active': account.is_active,
        'is_staff': account.is_staff,
        'suspended_at': account.suspended_at,
        'suspension_reason': account.suspension_reason,
        'date_joined': account.date_joined,
        'last_login': account.last_login,
    }


class AccountSearch(StaffView):
    def get(self, request):
        q = request.query_params.get('q', '').strip()
        queryset = Account.objects.order_by('-date_joined')
        if q:
            queryset = queryset.filter(Q(username__icontains=q) | Q(email__icontains=q) | Q(pk=int(q) if q.isdigit() else -1))
        if request.query_params.get('suspended') == '1':
            queryset = queryset.filter(suspended_at__isnull=False)
        return Response([_account_row(account) for account in queryset[:PAGE_SIZE]])


class AccountDetail(StaffView):
    def get(self, request, pk):
        account = get_object_or_404(Account, pk=pk)
        live = LiveAnimalPost.objects.filter(account=account).select_related('account').order_by('-created_at')
        equipment = EquipmentPost.objects.filter(account=account).select_related('account').order_by('-created_at')
        return Response({
            **_account_row(account),
            'listings': [_listing_row(post) for post in [*live[:20], *equipment[:20]]],
            'listing_count': live.count() + equipment.count(),
            'reports_against': Report.objects.filter(
                Q(live_animal_post__account=account) | Q(equipment_post__account=account) | Q(reported_account=account),
            ).count(),
            'reports_filed': Report.objects.filter(reporter=account).count(),
            'inquiries_sent': ContactRequest.objects.filter(requester=account).count() if hasattr(ContactRequest, 'requester') else None,
            'reviews': account.total_reviews,
            'rating': account.seller_rating,
            'open_strikes': BiddingStrike.objects.filter(account=account, cleared_at__isnull=True).count(),
            'incidents': Incident.objects.filter(account=account).count(),
            'history': [_action_row(item) for item in StaffAction.objects.filter(target_type='account.account', target_id=account.pk)[:20]],
        })


class AccountAction(StaffView):
    def post(self, request, pk, action):
        account = get_object_or_404(Account, pk=pk)
        reason = _reason(request)
        if action == 'suspend':
            services.suspend(account, request.user, reason)
        elif action == 'unsuspend':
            services.unsuspend(account, request.user, reason)
        elif action == 'plan':
            services.set_plan(account, request.data.get('plan'), request.user, reason)
        elif action == 'verify':
            services.set_verified(account, bool(request.data.get('verified')), request.user, reason)
        elif action == 'clear-strikes':
            services.clear_strikes(account, request.user, reason)
        else:
            raise ValidationError({'detail': _('Unknown action.')})
        account.refresh_from_db()
        return Response(_account_row(account))


# --- Species requests ------------------------------------------------------------------------------

class SpeciesRequestQueue(StaffView):
    def get(self, request):
        pending = SpeciesRequest.objects.filter(status=SpeciesRequest.Status.PENDING).annotate(listing_count=Count('listings')).order_by('created_at')
        return Response([
            {'id': item.pk, 'name': item.name, 'listing_count': item.listing_count, 'created_at': item.created_at,
             'match': getattr(species_catalog.find_species(item.name), 'name', None)}
            for item in pending
        ])


class SpeciesRequestDecision(StaffView):
    def post(self, request, pk):
        item = get_object_or_404(SpeciesRequest, pk=pk, status=SpeciesRequest.Status.PENDING)
        decision = request.data.get('decision')
        if decision == 'new':
            count = species_catalog.create_and_approve(item, request.user, str(request.data.get('name', '')).strip())
        elif decision == 'existing':
            species = get_object_or_404(Species, pk=request.data.get('species'))
            count = species_catalog.approve(item, species, request.user)
        elif decision == 'reject':
            count = species_catalog.reject(item, request.user, _reason(request))
        else:
            raise ValidationError({'decision': [_('Choose new, existing or reject.')]})
        services.log(request.user, f'species.{decision}', f'{decision} species request "{item.name}" ({count} listing(s))', item, _reason(request))
        return Response({'listings': count})


# --- Permits (species that need one: post/protected.py) ------------------------------------------

class PermitQueue(StaffView):
    def get(self, request):
        pending = (
            LiveAnimalPost.objects.filter(permit_status=LiveAnimalPost.PermitStatus.PENDING)
            .select_related('account', 'species').order_by('updated_at')
        )
        return Response([
            {**_listing_row(post), 'species': post.species.name if post.species else None,
             'rule_note': post.species.trade_rule_note if post.species else '', 'permit_number': post.permit_number}
            for post in pending
        ])


class PermitDecision(StaffView):
    def post(self, request, pk):
        post = get_object_or_404(LiveAnimalPost.objects.select_related('account'), pk=pk, permit_status=LiveAnimalPost.PermitStatus.PENDING)
        decision = request.data.get('decision')
        if decision not in ('approve', 'reject'):
            raise ValidationError({'decision': [_('Choose approve or reject.')]})
        protected.decide_permit(post, decision == 'approve', _reason(request))
        services.log(request.user, f'permit.{decision}', f'{decision} permit "{post.permit_number}" on "{post.title}"', post, _reason(request))
        return Response({'permit_status': post.permit_status})


# --- Seller applications ---------------------------------------------------------------------------

class ApplicationQueue(StaffView):
    def get(self, request):
        pending = SellerApplication.objects.filter(status=SellerApplication.Status.PENDING).select_related('account').order_by('created_at')
        return Response([
            {'id': item.pk, 'plan': item.plan, 'shop_name': item.shop_name, 'animals': item.animals, 'links': item.links,
             'account': {'id': item.account_id, 'username': item.account.username, 'plan': item.account.plan},
             'created_at': item.created_at}
            for item in pending
        ])


class ApplicationDecision(StaffView):
    def post(self, request, pk):
        item = get_object_or_404(SellerApplication, pk=pk)
        decision = request.data.get('decision')
        if decision == 'approve':
            decided = applications.approve(item, request.user)
        elif decision == 'decline':
            item.decline_reason = _reason(request)[:500]
            item.save(update_fields=['decline_reason'])
            decided = applications.decline(item, request.user)
        else:
            raise ValidationError({'decision': [_('Choose approve or decline.')]})
        if not decided:
            raise ValidationError({'detail': _('This application was already decided.')})
        services.log(request.user, f'application.{decision}', f'{decision} {item.account.username}\'s {item.plan} application', item, _reason(request))
        return Response({'status': decision})


# --- Money -----------------------------------------------------------------------------------------

class MoneyQueue(StaffView):
    """Payments waiting for staff confirmation (manual mode), sellers to pay out, and disputes."""

    def get(self, request):
        def money(item, kind, account, extra=None):
            return {'kind': kind, 'id': item.pk, 'amount': str(getattr(item, 'amount', None) or getattr(item, 'balance', '') or getattr(item, 'price', '')),
                    'account': account.username, 'auction': item.auction_id, 'created_at': item.created_at, **(extra or {})}
        deposits = Deposit.objects.filter(status=Deposit.Status.PENDING).select_related('account')
        purchases = BuyNowPurchase.objects.filter(status=BuyNowPurchase.Status.PENDING).select_related('buyer')
        balances = Order.objects.filter(balance_status=Order.BalanceStatus.PENDING).select_related('buyer')
        payouts = Order.objects.filter(status=Order.Status.COMPLETED, paid_out_at__isnull=True).select_related('auction__seller')
        disputes = Order.objects.filter(status=Order.Status.DISPUTED).select_related('buyer')
        return Response({
            'payments': [money(d, 'deposit', d.account) for d in deposits]
            + [money(p, 'buy_now', p.buyer) for p in purchases]
            + [money(o, 'balance', o.buyer) for o in balances],
            'payouts': [money(o, 'payout', o.auction.seller, {'amount': str(o.price)}) for o in payouts],
            'disputes': [money(o, 'dispute', o.buyer, {'amount': str(o.price), 'problem': o.problem_report}) for o in disputes],
        })


class MoneyAction(StaffView):
    def post(self, request, kind, pk, action):
        if kind == 'deposit' and action == 'mark-paid':
            target = get_object_or_404(Deposit, pk=pk, status=Deposit.Status.PENDING)
            auction_services.confirm_deposit(target)
        elif kind == 'buy_now' and action == 'mark-paid':
            target = get_object_or_404(BuyNowPurchase, pk=pk)
            auction_services.confirm_buy_now(target)
        elif kind == 'balance' and action == 'mark-paid':
            target = get_object_or_404(Order, pk=pk, balance_status=Order.BalanceStatus.PENDING)
            auction_orders.confirm_order_payment(target)
        elif kind == 'payout' and action == 'mark-paid':
            target = get_object_or_404(Order, pk=pk, status=Order.Status.COMPLETED, paid_out_at__isnull=True)
            auction_orders.mark_paid_out(target)
        elif kind == 'dispute' and action in ('refund-buyer', 'complete-sale'):
            target = get_object_or_404(Order, pk=pk, status=Order.Status.DISPUTED)
            auction_orders.resolve_dispute(target, refund_buyer=action == 'refund-buyer')
        else:
            raise ValidationError({'detail': _('Unknown action.')})
        services.log(request.user, f'money.{kind}.{action}', f'{action} {kind} #{pk}', target, _reason(request))
        return Response(status=status.HTTP_204_NO_CONTENT)


# --- Banner, switches, audit -----------------------------------------------------------------------

class BannerSerializer(serializers.ModelSerializer):
    class Meta:
        model = SiteBanner
        fields = ['message_en', 'message_zh', 'level', 'active', 'ends_at', 'updated_at']
        read_only_fields = ['updated_at']

    def validate(self, data):
        if data.get('active') and not (data.get('message_en', '').strip() and data.get('message_zh', '').strip()):
            raise ValidationError({'detail': _('Write the banner in both languages before turning it on.')})
        return data


class Banner(StaffView):
    def get(self, request):
        return Response(BannerSerializer(SiteBanner.current()).data)

    def put(self, request):
        serializer = BannerSerializer(SiteBanner.current(), data=request.data)
        serializer.is_valid(raise_exception=True)
        banner = serializer.save()
        services.log(request.user, 'banner.update', f'Banner {"on" if banner.active else "off"}: {banner.message_en[:200]}', banner)
        return Response(BannerSerializer(banner).data)


class PublicBanner(APIView):
    """`GET /api/v1/site/banner/`: the banner to show, or nothing."""
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        banner = SiteBanner.current()
        if not banner.active or (banner.ends_at and banner.ends_at <= timezone.now()):
            return Response({'active': False})
        return Response({'active': True, 'level': banner.level, 'message_en': banner.message_en, 'message_zh': banner.message_zh})


class PublicExpos(APIView):
    """`GET /api/v1/site/expos/`: published expos that haven't ended, soonest first (both languages)."""
    permission_classes = [permissions.AllowAny]

    def get(self, request):
        today = timezone.localdate()
        expos = Expo.objects.filter(is_published=True).filter(
            Q(ends_on__gte=today) | Q(ends_on__isnull=True, starts_on__gte=today),
        )[:50]
        return Response([{
            'id': expo.pk, 'name_en': expo.name_en, 'name_zh': expo.name_zh or expo.name_en,
            'starts_on': expo.starts_on, 'ends_on': expo.ends_on or expo.starts_on,
            'city': expo.city, 'venue': expo.venue, 'url': expo.url,
        } for expo in expos])


class Switches(StaffView):
    def get(self, request):
        return Response([{'name': name, 'enabled': enabled, 'description': str(switches.description(name))} for name, enabled in switches.all_switches().items()])

    def put(self, request):
        name = request.data.get('name')
        if name not in switches.SWITCHES:
            raise ValidationError({'name': [_('Unknown switch.')]})
        enabled = bool(request.data.get('enabled'))
        switches.set_enabled(name, enabled)
        services.log(request.user, 'switch.set', f'Turned {name} {"on" if enabled else "off"}', reason=_reason(request))
        return self.get(request)


def _action_row(item):
    return {
        'id': item.pk, 'actor': item.actor.username if item.actor else None, 'action': item.action,
        'target_type': item.target_type, 'target_id': item.target_id, 'summary': item.summary,
        'reason': item.reason, 'created_at': item.created_at,
    }


class AuditLog(StaffView):
    def get(self, request):
        queryset = StaffAction.objects.select_related('actor')
        if request.query_params.get('actor'):
            queryset = queryset.filter(actor__username=request.query_params['actor'])
        return Response([_action_row(item) for item in queryset[:200]])


# --- Shill-bid flags (auctions) --------------------------------------------------------------------

class ShillFlagQueue(StaffView):
    def get(self, request):
        from auction.models import ShillFlag
        flags = _open_shill_flags().select_related('bidder', 'seller', 'auction')
        return Response([
            {'id': flag.pk, 'bidder': flag.bidder.username, 'bidder_id': flag.bidder_id, 'seller': flag.seller.username,
             'seller_id': flag.seller_id, 'auction': flag.auction_id, 'signals': flag.signals, 'score': flag.score,
             'created_at': flag.created_at}
            for flag in flags.order_by('-score', '-created_at')
        ])


class ShillFlagDecision(StaffView):
    def post(self, request, pk):
        from auction.models import ShillFlag
        flag = get_object_or_404(ShillFlag, pk=pk, status=ShillFlag.Status.OPEN)
        decision = request.data.get('decision')
        if decision not in ('dismiss', 'confirm'):
            raise ValidationError({'decision': [_('Choose dismiss or confirm.')]})
        flag.status = ShillFlag.Status.DISMISSED if decision == 'dismiss' else ShillFlag.Status.CONFIRMED
        flag.reviewed_by = request.user
        flag.reviewed_at = timezone.now()
        flag.save(update_fields=['status', 'reviewed_by', 'reviewed_at'])
        services.log(request.user, f'shill.{decision}', f'{decision} shill-bid flag on {flag.bidder.username} (seller {flag.seller.username})', flag, _reason(request))
        return Response({'status': flag.status})
