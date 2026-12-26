"""
"Which reptile suits me?": ranks the published keeping profiles against a newcomer's answers. A hard
mismatch (no room for it, a food they won't handle, an expert-only species for a first reptile)
rules a species out; softer ones lower its score. Each match says why, as reason codes the site
translates.
"""
from .models import KeepingProfile

SPACE_ORDER = ['small', 'medium', 'large']
# The most a first setup may cost for each budget answer, in NT$; None = no limit.
BUDGETS = {'low': 5000, 'mid': 12000, 'high': None}
YEARS = {'short': 10, 'medium': 20, 'long': None}
# Which foods the keeper has to handle for each diet.
DIET_NEEDS = {
    'insects': {'insects'},
    'rodents': {'rodents'},
    'plants': {'plants'},
    'omnivore': {'insects', 'plants'},
    'prepared': set(),  # a powdered diet; insects are a treat
    'fish': set(),
}
CHOICES = {
    'experience': ('none', 'some', 'lots'),
    'space': tuple(SPACE_ORDER),
    'budget': tuple(BUDGETS),
    'handling': ('often', 'sometimes', 'watch'),
    'active': ('day', 'night', 'any'),
    'years': tuple(YEARS),
}
FOODS = ('insects', 'rodents', 'plants')
MAX_RESULTS = 6


def score(profile, answers, setup_low):
    """(score, reasons) for one profile, or None when it's ruled out."""
    reasons = []
    points = 100
    experience = answers['experience']
    if profile.level == KeepingProfile.Level.ADVANCED and experience == 'none':
        return None
    if profile.level == KeepingProfile.Level.INTERMEDIATE and experience == 'none':
        points -= 25
    elif profile.level == KeepingProfile.Level.ADVANCED and experience == 'some':
        points -= 20
    elif profile.level == KeepingProfile.Level.BEGINNER:
        reasons.append('beginner')

    if SPACE_ORDER.index(profile.space) > SPACE_ORDER.index(answers['space']):
        return None
    reasons.append('fitsSpace')

    if not DIET_NEEDS[profile.diet] <= set(answers['foods']):
        return None

    budget = BUDGETS[answers['budget']]
    if budget is not None:
        if setup_low > budget * 1.5:
            return None
        if setup_low > budget:
            points -= 30
            reasons.append('overBudget')
        else:
            reasons.append('withinBudget')

    handling = answers['handling']
    if handling == 'often':
        if profile.handling == KeepingProfile.Handling.LOOK:
            points -= 40
        elif profile.handling == KeepingProfile.Handling.TOLERATES:
            points -= 10
        else:
            reasons.append('handlesWell')
    elif handling == 'sometimes':
        if profile.handling == KeepingProfile.Handling.LOOK:
            points -= 15
        else:
            reasons.append('handlesWell')
    elif profile.handling == KeepingProfile.Handling.LOOK:
        reasons.append('display')

    active = answers['active']
    if active != 'any':
        if profile.active == active:
            reasons.append('dayActive' if active == 'day' else 'nightActive')
        elif profile.active == KeepingProfile.Active.DUSK:
            points -= 5
        else:
            points -= 15

    limit = YEARS[answers['years']]
    if limit is not None and profile.lifespan_years > limit + 5:
        points -= 30
        reasons.append('livesLong')
    return points, reasons


def rank(answers):
    profiles = KeepingProfile.objects.filter(is_published=True).select_related('species').prefetch_related('setup_items')
    matches = []
    for profile in profiles:
        setup_low, setup_high = profile.setup_range()
        result = score(profile, answers, setup_low)
        if result is None:
            continue
        points, reasons = result
        matches.append((points, profile, reasons, setup_low, setup_high))
    matches.sort(key=lambda match: (-match[0], match[1].species.name))
    return matches[:MAX_RESULTS]
