"""
The rules for offers, reservations and hand-overs live here, not in the views (AGENTS.md §3). The
policy numbers are settings: OFFER_EXPIRY_HOURS, OFFER_MAX_OPEN, OFFER_MAX_MOVES,
DEAL_RESERVATION_DAYS, DEAL_HEALTH_GUARANTEE_MAX_DAYS.

A deal changes the listing it's about: starting one marks the listing (or the clutch animal) reserved,
completing it marks it sold, and a deal that ends any other way puts it back on sale if nothing else
holds it. Every change locks the listing row first, so two accepts can't both win.
"""
from datetime import timedelta

from django.conf import settings
from django.db import transaction
from django.db.models import Q
from django.utils import timezone
from django.utils.translation import gettext as _
from rest_framework.exceptions import PermissionDenied, ValidationError

from account.models import Block
from alerts.services import listing_path, notify
from post import clutch
from post.models import BasePost, ClutchAnimal, ContactRequest, EquipmentPost, LiveAnimalPost

from . import checklist
from .models import Deal, DealMessage, Offer

Status = BasePost.Status
listing_path_for = listing_path


# --- Listings ---------------------------------------------------------------------------------------

def link_fields(post, clutch_animal=None):
    is_equipment = isinstance(post, EquipmentPost)
    title = post.title if clutch_animal is None else f'{post.title} ({clutch_animal})'
    return {
        'live_animal_post': None if is_equipment else post,
        'equipment_post': post if is_equipment else None,
        'clutch_animal': clutch_animal,
        'title': title[:250],
        'is_equipment': is_equipment,
    }


def find_listing(listing_type, listing_id, viewer=None):
    """The listing a request names, if the viewer may see it (published, or their own)."""
    model = {'live_animal': LiveAnimalPost, 'equipment': EquipmentPost}.get(listing_type)
    if model is None:
        raise ValidationError({'listing_type': [_('Choose a live animal or equipment listing.')]})
    queryset = model.objects.select_related('account')
    visible = LiveAnimalPost.PUBLISHED if model is LiveAnimalPost else Q(is_hidden=False, account__is_active=True)
    if viewer is not None and viewer.is_authenticated:
        visible |= Q(account=viewer)
    post = queryset.filter(visible, pk=listing_id).first() if str(listing_id).isdigit() else None
    if post is None:
        raise ValidationError({'detail': _('This listing could not be found.')})
    return post


def _lock_listing(post):
    return type(post).objects.select_for_update().get(pk=post.pk)


def _check_item(post, clutch_animal_id):
    """The clutch animal a request names (None for a single animal or item), checked against the listing."""
    has_clutch = isinstance(post, LiveAnimalPost) and post.clutch_animals.exists()
    if not has_clutch:
        if clutch_animal_id:
            raise ValidationError({'clutch_animal': [_('This listing is not a clutch.')]})
        return None
    animal = post.clutch_animals.filter(pk=clutch_animal_id).first() if clutch_animal_id else None
    if animal is None:
        raise ValidationError({'clutch_animal': [_('Choose which animal of the clutch this is for.')]})
    return animal


def _item_status(post, animal):
    return animal.status if animal is not None else post.status


def _check_open_to_deals(post, animal, buyer):
    if post.account_id == buyer.pk:
        raise ValidationError({'detail': _("You can't make a deal on your own listing.")})
    if Block.exists_between(post.account_id, buyer.pk) or Block.exists_between(buyer.pk, post.account_id):
        raise PermissionDenied(_("You can't deal with this seller."))
    if post.status == Status.EXPIRED:
        raise ValidationError({'detail': _('This listing is no longer on the marketplace.')})
    status = _item_status(post, animal)
    if status == Status.SOLD:
        raise ValidationError({'detail': _('This listing has been sold.')})
    if post.auctions.filter(status='active').exists():
        raise ValidationError({'detail': _('This listing is being auctioned. Bid on the auction instead.')})
    return status


def _set_item_status(post, animal, status):
    if animal is not None:
        ClutchAnimal.objects.filter(pk=animal.pk).update(status=status)
        clutch.sync(post)
    elif post.status != Status.EXPIRED or status == Status.SOLD:
        post.status = status
        post.save(update_fields=['status', 'updated_at'])


def _money(value, field='amount'):
    from decimal import Decimal, InvalidOperation
    if value in (None, ''):
        return None
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, ValueError):
        amount = None
    if amount is None or not amount.is_finite() or amount < 0 or amount >= Decimal('100000000'):
        raise ValidationError({field: [_('Enter a price in NT$.')]})
    return amount.quantize(Decimal('0.01'))


def _move(by, amount, message):
    return {'by': by, 'amount': None if amount is None else str(amount), 'message': message, 'at': timezone.now().isoformat()}


# --- Offers -----------------------------------------------------------------------------------------

def upcoming_expos():
    from staff.models import Expo
    today = timezone.localdate()
    return Expo.objects.filter(is_published=True).filter(Q(ends_on__gte=today) | Q(ends_on__isnull=True, starts_on__gte=today))


def pickup_expo_for(post, expo_id):
    """The expo a buyer picked to collect at: upcoming, and one the seller is bringing this listing to."""
    if not expo_id:
        return None
    from .models import ExpoPickup
    field = 'equipment_post' if isinstance(post, EquipmentPost) else 'live_animal_post'
    pickup = ExpoPickup.objects.filter(expo_id=expo_id, expo__in=upcoming_expos(), **{field: post}).select_related('expo').first()
    if pickup is None:
        raise ValidationError({'pickup_expo': [_("The seller isn't bringing this to that expo.")]})
    return pickup.expo


def make_offer(buyer, post, *, clutch_animal_id=None, kind=Offer.Kind.PRICE, amount=None, swap_description='', message='',
               pickup_expo_id=None):
    if kind not in Offer.Kind.values:
        raise ValidationError({'kind': [_('Choose a price offer or a swap.')]})
    amount = _money(amount)
    if kind == Offer.Kind.PRICE and not amount:
        raise ValidationError({'amount': [_('Enter the price you would pay.')]})
    if kind == Offer.Kind.SWAP:
        if not post.open_to_trades:
            raise ValidationError({'detail': _("This seller isn't taking swaps for this listing.")})
        if not swap_description.strip():
            raise ValidationError({'swap_description': [_('Say what you would swap.')]})
    if isinstance(post, LiveAnimalPost) and post.is_rehoming:
        raise ValidationError({'detail': _('Rehoming animals are free. Send an inquiry instead.')})
    pickup_expo = pickup_expo_for(post, pickup_expo_id)
    with transaction.atomic():
        post = _lock_listing(post)
        animal = _check_item(post, clutch_animal_id)
        _check_open_to_deals(post, animal, buyer)
        expire_due()
        mine = Offer.objects.filter(buyer=buyer, status=Offer.Status.PENDING)
        same_item = mine.filter(**{k: v for k, v in link_fields(post, animal).items() if k in ('live_animal_post', 'equipment_post', 'clutch_animal')})
        if same_item.exists():
            raise ValidationError({'detail': _('You already have an offer waiting on this. Change it from your offers page.')})
        if mine.count() >= settings.OFFER_MAX_OPEN:
            raise ValidationError({'detail': _('You can have %(count)s offers waiting at a time. Withdraw one first.') % {'count': settings.OFFER_MAX_OPEN}})
        offer = Offer.objects.create(
            buyer=buyer, seller=post.account, kind=kind, amount=amount, pickup_expo=pickup_expo,
            swap_description=swap_description.strip(), history=[_move(Offer.Side.BUYER, amount, message.strip())],
            expires_at=timezone.now() + timedelta(hours=settings.OFFER_EXPIRY_HOURS), **link_fields(post, animal),
        )
    seller, username, title = offer.seller, buyer.username, offer.title
    transaction.on_commit(lambda: notify([seller], lambda: (
        _('%(buyer)s made you an offer') % {'buyer': username}, title,
    ), link='/offers'))
    return offer


def _lock_offer(offer):
    offer = Offer.objects.select_for_update().get(pk=offer.pk)
    if offer.status == Offer.Status.PENDING and offer.expires_at <= timezone.now():
        offer.status = Offer.Status.EXPIRED
        offer.save(update_fields=['status', 'updated_at'])
    if offer.status != Offer.Status.PENDING:
        raise ValidationError({'detail': _('This offer is no longer open.')})
    return offer


def _side(offer, account):
    if account.pk == offer.buyer_id:
        return Offer.Side.BUYER
    if account.pk == offer.seller_id:
        return Offer.Side.SELLER
    raise PermissionDenied(_('Only the buyer and seller can do this.'))


def respond(offer, account, action, *, amount=None, message=''):
    """accept, decline or counter (the side whose turn it is) or withdraw (the buyer, any time)."""
    message = (message or '').strip()
    # Close lapsed offers first, in their own transaction: the refusal below would roll it back.
    expire_due()
    with transaction.atomic():
        post = offer.post
        if post is None:
            raise ValidationError({'detail': _('This listing has been deleted.')})
        post = _lock_listing(post)
        offer = _lock_offer(offer)
        side = _side(offer, account)
        if action == 'withdraw':
            if side != Offer.Side.BUYER:
                raise PermissionDenied(_('Only the buyer can withdraw an offer.'))
            offer.status = Offer.Status.WITHDRAWN
        elif offer.turn() != side:
            raise ValidationError({'detail': _("It's the other side's turn to answer.")})
        elif action == 'decline':
            offer.status = Offer.Status.DECLINED
        elif action == 'counter':
            amount = _money(amount)
            if offer.kind == Offer.Kind.PRICE and not amount:
                raise ValidationError({'amount': [_('Enter the price you would pay.')]})
            if len(offer.history) >= settings.OFFER_MAX_MOVES:
                raise ValidationError({'detail': _("You've gone back and forth a lot. Accept or decline this one, or talk it over in an inquiry.")})
            offer.amount, offer.last_by = amount, side
            offer.expires_at = timezone.now() + timedelta(hours=settings.OFFER_EXPIRY_HOURS)
        elif action == 'accept':
            offer.status = Offer.Status.ACCEPTED
        else:
            raise ValidationError({'detail': _('Unknown action.')})
        offer.history = [*offer.history, _move(side, offer.amount if action != 'withdraw' else None, message) | {'action': action}]
        offer.save()
        deal = None
        if action == 'accept':
            deal = _start_deal(post, offer.clutch_animal, offer.buyer, price=offer.amount,
                               swap_description=offer.swap_description, offer=offer)
            if offer.pickup_expo_id:
                # Both already agreed where: the buyer asked to collect at the expo, the seller accepted.
                deal.meetup_expo_id, deal.meetup_proposed_by_id = offer.pickup_expo_id, offer.buyer_id
                deal.meetup_confirmed_at = timezone.now()
                deal.save(update_fields=['meetup_expo', 'meetup_proposed_by', 'meetup_confirmed_at'])
    other = offer.buyer if side == Offer.Side.SELLER else offer.seller
    username, title = account.username, offer.title
    texts = {
        'accept': lambda: (_('%(name)s accepted the offer') % {'name': username}, _('%(title)s is reserved. Plan the hand-over on the deal page.') % {'title': title}),
        'decline': lambda: (_('%(name)s declined the offer') % {'name': username}, title),
        'counter': lambda: (_('%(name)s made a counter-offer') % {'name': username}, title),
        'withdraw': lambda: (_('%(name)s withdrew their offer') % {'name': username}, title),
    }
    link = f'/deals/{deal.pk}' if deal else '/offers'
    transaction.on_commit(lambda: notify([other], texts[action], link=link))
    return offer, deal


# --- Deals ------------------------------------------------------------------------------------------

def _start_deal(post, animal, buyer, *, price=None, swap_description='', offer=None):
    """Call inside a transaction, with the listing locked."""
    if animal is not None:
        animal = ClutchAnimal.objects.get(pk=animal.pk)
    status = _check_open_to_deals(post, animal, buyer)
    if status == Status.RESERVED or Deal.objects.filter(status=Deal.Status.RESERVED, **_item_filter(post, animal)).exists():
        raise ValidationError({'detail': _('This is already reserved for someone else.')})
    care = post.guide_notes if isinstance(post, LiveAnimalPost) else ''
    deal = Deal.objects.create(
        buyer=buyer, seller_id=post.account_id, offer=offer, price=price, swap_description=swap_description,
        reserved_until=timezone.now() + timedelta(days=settings.DEAL_RESERVATION_DAYS), care_notes=care[:3000],
        **link_fields(post, animal),
    )
    _set_item_status(post, animal, Status.RESERVED)
    return deal


def _item_filter(post, animal):
    if animal is not None:
        return {'clutch_animal': animal}
    if isinstance(post, EquipmentPost):
        return {'equipment_post': post}
    return {'live_animal_post': post, 'clutch_animal__isnull': True}


def reserve_for_inquiry(seller, inquiry, *, clutch_animal_id=None, price=None):
    """The seller agreed a sale with someone who sent an inquiry (by chat, say) and reserves it for them."""
    if inquiry.post is None or inquiry.post.account_id != seller.pk:
        raise PermissionDenied(_('Only the seller can do this.'))
    price = _money(price, 'price')
    with transaction.atomic():
        post = _lock_listing(inquiry.post)
        animal = _check_item(post, clutch_animal_id)
        deal = _start_deal(post, animal, inquiry.requester, price=price)
    buyer, username, title = inquiry.requester, seller.username, deal.title
    transaction.on_commit(lambda: notify([buyer], lambda: (
        _('%(name)s reserved something for you') % {'name': username},
        _('%(title)s is reserved. Plan the hand-over on the deal page.') % {'title': title},
    ), link=f'/deals/{deal.pk}'))
    return deal


def _lock_deal(deal, account, *, reserved=True):
    deal = Deal.objects.select_for_update().get(pk=deal.pk)
    if deal.side_of(account) is None:
        raise PermissionDenied(_('Only the buyer and seller can do this.'))
    if reserved:
        if deal.status == Deal.Status.RESERVED and deal.reserved_until <= timezone.now():
            _end(deal, Deal.Status.EXPIRED)
        if deal.status != Deal.Status.RESERVED:
            raise ValidationError({'detail': _('This deal is no longer open.')})
    return deal


def _release(deal):
    """Put the item back on sale if this deal was what held it."""
    post = deal.post
    if post is None:
        return
    post = _lock_listing(post)
    animal = ClutchAnimal.objects.filter(pk=deal.clutch_animal_id).first() if deal.clutch_animal_id else None
    if _item_status(post, animal) == Status.RESERVED:
        _set_item_status(post, animal, Status.AVAILABLE)


def _end(deal, status, **fields):
    deal.status = status
    for key, value in fields.items():
        setattr(deal, key, value)
    deal.save()
    _release(deal)


def extend(deal, account):
    with transaction.atomic():
        deal = _lock_deal(deal, account)
        if deal.side_of(account) != Offer.Side.SELLER:
            raise PermissionDenied(_('Only the seller can extend the reservation.'))
        if deal.extended:
            raise ValidationError({'detail': _('A reservation can be extended once.')})
        deal.reserved_until += timedelta(days=settings.DEAL_RESERVATION_DAYS)
        deal.extended = True
        deal.save(update_fields=['reserved_until', 'extended'])
    _tell_other(deal, account, lambda name: (_('%(name)s extended the reservation') % {'name': name}, deal.title))
    return deal


def cancel(deal, account, reason, note=''):
    if reason not in Deal.CancelReason.values:
        raise ValidationError({'cancel_reason': [_('Choose why you are cancelling.')]})
    with transaction.atomic():
        deal = _lock_deal(deal, account)
        _end(deal, Deal.Status.CANCELLED, cancelled_by=account, cancel_reason=reason, cancel_note=(note or '').strip()[:300])
    _tell_other(deal, account, lambda name: (_('%(name)s cancelled the deal') % {'name': name}, deal.title))
    return deal


def propose_meetup(deal, account, *, place='', at=None, expo=None):
    place = (place or '').strip()
    if not place and expo is None:
        raise ValidationError({'meetup_place': [_('Say where to meet, or pick an expo.')]})
    if at is None:
        raise ValidationError({'meetup_at': [_('Pick a day and time.')]})
    if at <= timezone.now():
        raise ValidationError({'meetup_at': [_('Pick a time in the future.')]})
    with transaction.atomic():
        deal = _lock_deal(deal, account)
        deal.meetup_place, deal.meetup_at, deal.meetup_expo = place[:200], at, expo
        deal.meetup_proposed_by, deal.meetup_confirmed_at = account, None
        deal.save(update_fields=['meetup_place', 'meetup_at', 'meetup_expo', 'meetup_proposed_by', 'meetup_confirmed_at'])
    _tell_other(deal, account, lambda name: (_('%(name)s suggested a meet-up') % {'name': name}, deal.title))
    return deal


def confirm_meetup(deal, account):
    with transaction.atomic():
        deal = _lock_deal(deal, account)
        if deal.meetup_at is None:
            raise ValidationError({'detail': _('No meet-up has been suggested yet.')})
        if deal.meetup_proposed_by_id == account.pk:
            raise ValidationError({'detail': _('The other side has to confirm the meet-up you suggested.')})
        deal.meetup_confirmed_at = timezone.now()
        deal.save(update_fields=['meetup_confirmed_at'])
    _tell_other(deal, account, lambda name: (_('%(name)s confirmed the meet-up') % {'name': name}, deal.title))
    return deal


def set_guarantee(deal, account, *, days, terms=''):
    try:
        days = int(days)
    except (TypeError, ValueError):
        days = -1
    if not 0 <= days <= settings.DEAL_HEALTH_GUARANTEE_MAX_DAYS:
        raise ValidationError({'health_guarantee_days': [
            _('Choose between 0 and %(count)s days.') % {'count': settings.DEAL_HEALTH_GUARANTEE_MAX_DAYS}]})
    with transaction.atomic():
        deal = _lock_deal(deal, account)
        if deal.side_of(account) != Offer.Side.SELLER:
            raise PermissionDenied(_('Only the seller can set the health guarantee.'))
        if deal.buyer_confirmed_at:
            raise ValidationError({'detail': _("The buyer has already confirmed the hand-over, so the guarantee can't change.")})
        deal.health_guarantee_days, deal.guarantee_terms = days, (terms or '').strip()[:500]
        deal.save(update_fields=['health_guarantee_days', 'guarantee_terms'])
    return deal


def confirm_handover(deal, account, *, checks, note=''):
    """One side ticks the checklist and confirms. When both have, the sale is complete."""
    with transaction.atomic():
        deal = _lock_deal(deal, account)
        side = deal.side_of(account)
        setattr(deal, f'{side}_checks', checklist.clean(deal, checks))
        setattr(deal, f'{side}_note', (note or '').strip()[:500])
        setattr(deal, f'{side}_confirmed_at', timezone.now())
        completed = bool(deal.buyer_confirmed_at and deal.seller_confirmed_at)
        if completed:
            deal.status, deal.completed_at = Deal.Status.COMPLETED, timezone.now()
        deal.save()
        if completed:
            _complete(deal)
    if completed:
        notify([deal.buyer, deal.seller], lambda: (_('Handed over: %(title)s') % {'title': deal.title},
                                                   _('Thanks for using the checklist. You can leave a review on the deal page.')),
               link=f'/deals/{deal.pk}')
    else:
        _tell_other(deal, account, lambda name: (_('%(name)s confirmed the hand-over') % {'name': name},
                                                 _('Tick the checklist on the deal page to finish.')))
    return deal


def _complete(deal):
    post = deal.post
    if post is None:
        return
    post = _lock_listing(post)
    animal = ClutchAnimal.objects.filter(pk=deal.clutch_animal_id).first() if deal.clutch_animal_id else None
    _set_item_status(post, animal, Status.SOLD)
    if animal is None and deal.price:
        from market import services as market
        market.record_sale_price(post, deal.price)
    # Anyone else still waiting with an offer on the same animal or item hears it's gone.
    others = Offer.objects.filter(status=Offer.Status.PENDING, **_item_filter(post, animal))
    buyers = [offer.buyer for offer in others.select_related('buyer')]
    others.update(status=Offer.Status.DECLINED, updated_at=timezone.now())
    title = deal.title
    transaction.on_commit(lambda: notify(buyers, lambda: (_('%(title)s has been sold') % {'title': title},
                                                          _('Your offer has been closed.')), link='/offers'))
    if isinstance(post, LiveAnimalPost):
        from passports.services import hand_over_for_sale
        hand_over_for_sale(post, deal.buyer, clutch_animal=animal)


def update_care_notes(deal, account, text):
    with transaction.atomic():
        deal = _lock_deal(deal, account, reserved=False)
        if deal.side_of(account) != Offer.Side.SELLER:
            raise PermissionDenied(_('Only the seller can edit the care notes.'))
        if deal.status in (Deal.Status.CANCELLED, Deal.Status.EXPIRED):
            raise ValidationError({'detail': _('This deal is no longer open.')})
        deal.care_notes = (text or '').strip()[:3000]
        deal.save(update_fields=['care_notes'])
    return deal


def post_message(deal, account, text):
    text = (text or '').strip()
    if not text:
        raise ValidationError({'text': [_('Write a message first.')]})
    if deal.side_of(account) is None:
        raise PermissionDenied(_('Only the buyer and seller can do this.'))
    if deal.status in (Deal.Status.CANCELLED, Deal.Status.EXPIRED):
        raise ValidationError({'detail': _('This deal is no longer open.')})
    message = DealMessage.objects.create(deal=deal, author=account, text=text[:1000])
    if deal.status == Deal.Status.COMPLETED and account.pk == deal.buyer_id:
        build = lambda name: (_('%(name)s sent an update') % {'name': name}, deal.title)  # noqa: E731
    else:
        build = lambda name: (_('New message from %(name)s') % {'name': name}, deal.title)  # noqa: E731
    _tell_other(deal, account, build)
    return message


def _tell_other(deal, account, build):
    other, name, deal_id = deal.other_party(account), account.username, deal.pk
    transaction.on_commit(lambda: notify([other], lambda: build(name), link=f'/deals/{deal_id}'))


# --- Deadlines --------------------------------------------------------------------------------------

def expire_due(now=None):
    """Close offers nobody answered in time and reservations that ran out. Returns how many changed."""
    now = now or timezone.now()
    changed = Offer.objects.filter(status=Offer.Status.PENDING, expires_at__lte=now).update(
        status=Offer.Status.EXPIRED, updated_at=now,
    )
    for deal_id in Deal.objects.filter(status=Deal.Status.RESERVED, reserved_until__lte=now).values_list('pk', flat=True):
        with transaction.atomic():
            deal = Deal.objects.select_for_update().get(pk=deal_id)
            if deal.status != Deal.Status.RESERVED:
                continue
            _end(deal, Deal.Status.EXPIRED)
            title, link = deal.title, f'/deals/{deal.pk}'
            parties = [deal.buyer, deal.seller]
            transaction.on_commit(lambda parties=parties, title=title, link=link: notify(parties, lambda: (
                _('The reservation ran out: %(title)s') % {'title': title},
                _("It's back on sale."),
            ), link=link))
        changed += 1
    return changed


# --- Who may review whom ----------------------------------------------------------------------------

def has_dealt(seller, buyer):
    """A seller may review a buyer they reserved something for, or sold to at auction."""
    from auction.models import Order
    if Deal.objects.filter(seller=seller, buyer=buyer).exists():
        return True
    return Order.objects.filter(auction__seller=seller, buyer=buyer).exclude(status__in=['awaiting_payment']).exists()


def bought_from(buyer, seller):
    """A completed deal lets the buyer review the seller (account/reviews.py)."""
    return Deal.objects.filter(seller=seller, buyer=buyer, status=Deal.Status.COMPLETED).exists()


def inquiry_for(seller, inquiry_id):
    inquiry = ContactRequest.objects.select_related('requester', 'live_animal_post', 'equipment_post').filter(pk=inquiry_id).first()
    if inquiry is None or inquiry.post is None or inquiry.post.account_id != seller.pk:
        raise ValidationError({'inquiry': [_('Choose one of the inquiries you received.')]})
    return inquiry
