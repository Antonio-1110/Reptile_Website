"""
Protected and banned species: listings of animals that can't legally be sold in Taiwan never go up,
and ones that need a permit wait until staff check it.

Two Taiwan rules matter here (legal check still needed; see the PR that added this):
- Wildlife Conservation Act (野生動物保育法) Article 35: protected wildlife (保育類, the 陸域保育類野生動物名錄,
  classes I-III) may not be sold or displayed for sale without the authority's approval. Breaking it
  is a criminal offence (Article 40).
- From 2026-05-01 households may not keep the animals on the "指定禁止飼養輸入或輸出之動物" list (641
  species, including every viper, Viperidae 蝮蛇科, every elapid, Elapidae 蝙蝠蛇科, and the saltwater
  crocodile), so they can't be sold to keepers either.

Each species carries its rule (Species.trade_rule), set by staff in the admin and seeded by migration
post/0032. Prohibited species can't be listed; "permit" species can, but the listing stays unpublished
until staff check the permit number. Names typed for a species that isn't in the list are also checked
against the banned groups below, so "Gaboon viper" is refused at once instead of waiting for review.
"""
import re

from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext as _

from alerts.services import listing_path, notify

from .models import BasePost, LiveAnimalPost, Species

# Whole groups that can't be kept, matched in typed species names. Kept narrow: a false match refuses a
# legal listing, so each entry is a family's common name or a genus name, not a loose word.
BANNED_GROUP_PATTERNS = [re.compile(pattern, re.IGNORECASE) for pattern in (
    # Vipers and pit vipers (Viperidae)
    r'蝮', r'龜殼花', r'百步蛇', r'青竹絲', r'響尾蛇', r'烙鐵頭', r'鎖鏈蛇', r'鎖蛇', r'極北蝰', r'蝰',
    r'(?<!false )\bvipers?\b(?! boa)', r'rattlesnake', r'pit ?viper', r'\badders?\b', r'bushmaster', r'fer-de-lance',
    r'copperhead', r'cottonmouth', r'water moccasin',
    r'\b(?:crotalus|sistrurus|bothrops|bothriechis|agkistrodon|deinagkistrodon|trimeresurus|protobothrops|'
    r'ovophis|gloydius|lachesis|vipera|daboia|bitis|echis|cerastes|atheris|macrovipera|montivipera|'
    r'calloselasma|tropidolaemus|causus)\b',
    # Cobras, kraits, mambas, coral snakes, sea snakes and other elapids (Elapidae)
    r'眼鏡蛇', r'眼鏡王蛇', r'雨傘節', r'環蛇', r'曼巴', r'太攀', r'海蛇', r'珊瑚蛇',
    r'\bcobras?\b', r'\bkraits?\b', r'\bmambas?\b', r'taipan', r'death adder', r'(?<!false )coral snake', r'sea snake',
    r'\b(?:naja|ophiophagus|bungarus|dendroaspis|micrurus|oxyuranus|pseudechis|pseudonaja|acanthophis|'
    r'notechis|hydrophis|laticauda|aspidelaps|hemachatus|walterinnesia|calliophis|sinomicrurus)\b',
    # Saltwater (estuarine) crocodile
    r'河口鱷', r'鹹水鱷', r'灣鱷', r'saltwater crocodile', r'estuarine crocodile', r'crocodylus porosus',
)]


def banned_group(name):
    """Whether a typed species name is one of the groups households may not keep (see the module doc)."""
    return any(pattern.search(name or '') for pattern in BANNED_GROUP_PATTERNS)


def prohibited_message(species=None):
    if species is not None and species.trade_rule_note:
        return _("%(name)s can't be listed on Reptilian: it's a protected or banned species (%(note)s).") % {
            'name': species.name, 'note': species.trade_rule_note,
        }
    return _("This species can't be listed on Reptilian: it's protected, or households in Taiwan may not keep it.")


def group_ban_message(name):
    return _('"%(name)s" can\'t be listed on Reptilian: households in Taiwan may not keep vipers, cobras and '
             'other venomous elapids, or saltwater crocodiles (指定禁止飼養動物, from 1 May 2026).') % {'name': name}


def permit_status_for(species, permit_number, current_status=''):
    """
    The permit status a listing of `species` should have once saved: none needed, waiting for a number,
    or waiting for staff. A number staff already checked stays checked until it changes.
    """
    if species is None or species.trade_rule != Species.TradeRule.PERMIT:
        return LiveAnimalPost.PermitStatus.NOT_NEEDED
    if not permit_number:
        return LiveAnimalPost.PermitStatus.NEEDED
    if current_status in (LiveAnimalPost.PermitStatus.APPROVED, LiveAnimalPost.PermitStatus.REJECTED):
        return current_status
    return LiveAnimalPost.PermitStatus.PENDING


ON_SALE = [BasePost.Status.AVAILABLE, BasePost.Status.RESERVED]


@transaction.atomic
def apply_rule(species):
    """
    Bring the species' existing listings in line after staff change its rule: a prohibited species'
    listings still for sale are hidden, a permit species' listings wait for a permit check, and an
    allowed species' listings need none. Sellers whose listings change are told. Returns how many changed.
    """
    listings = LiveAnimalPost.objects.filter(species=species).select_related('account')
    changed = []
    if species.trade_rule == Species.TradeRule.PROHIBITED:
        for post in listings.filter(status__in=ON_SALE, is_hidden=False):
            post.is_hidden = True
            post.save(update_fields=['is_hidden', 'updated_at'])
            changed.append(post)
        message = lambda post: (
            _('Listing taken down: %(title)s') % {'title': post.title},
            prohibited_message(species),
        )
    elif species.trade_rule == Species.TradeRule.PERMIT:
        for post in listings.exclude(permit_status=LiveAnimalPost.PermitStatus.APPROVED):
            status = permit_status_for(species, post.permit_number, post.permit_status)
            if status != post.permit_status:
                post.permit_status = status
                post.save(update_fields=['permit_status', 'updated_at'])
                if post.status in ON_SALE:
                    changed.append(post)
        message = lambda post: (
            _('Permit needed: %(title)s') % {'title': post.title},
            _('%(species)s now needs a permit to be sold. "%(title)s" is off the marketplace until you add the permit number and we check it.') % {
                'species': species.name, 'title': post.title,
            },
        )
    else:
        listings.exclude(permit_status=LiveAnimalPost.PermitStatus.NOT_NEEDED).update(
            permit_status=LiveAnimalPost.PermitStatus.NOT_NEEDED, updated_at=timezone.now(),
        )
        return 0
    for post in changed:
        transaction.on_commit(lambda post=post: notify([post.account], lambda: message(post), link=listing_path(post)))
    return len(changed)


@transaction.atomic
def decide_permit(post, approve, note=''):
    """Staff checked a listing's permit number: publish the listing, or keep it off with the reason."""
    post.permit_status = LiveAnimalPost.PermitStatus.APPROVED if approve else LiveAnimalPost.PermitStatus.REJECTED
    post.permit_note = '' if approve else note[:500]
    post.save(update_fields=['permit_status', 'permit_note', 'updated_at'])
    def build():
        values = {'title': post.title, 'note': note}
        if approve:
            return _('Permit checked: %(title)s') % values, _('"%(title)s" is now on the marketplace.') % values
        subject = _('Permit not accepted: %(title)s') % values
        if note:
            return subject, _('We couldn\'t accept the permit for "%(title)s" (%(note)s). It stays off the marketplace.') % values
        return subject, _('We couldn\'t accept the permit for "%(title)s". It stays off the marketplace.') % values
    transaction.on_commit(lambda: notify([post.account], build, link=listing_path(post)))
    if approve:
        from account import follows
        transaction.on_commit(lambda: follows.tell_followers_when_published([post]))
