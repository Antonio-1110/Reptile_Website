import { getLocationKey, getLocationLabel } from '../../constants/locations';

// Matches ANIMAL_GROUPS in backend/boarding/models.py.
export const ANIMAL_GROUPS = ['snakes', 'lizards', 'geckos', 'turtles', 'amphibians', 'invertebrates'];
export const CARE_AT = ['sitter', 'owner', 'both'];

export const isoDate = (iso) => new Date(`${iso}T00:00:00`);

export function nightsBetween(start, end) {
  if (!start || !end) return 0;
  return Math.max(0, Math.round((isoDate(end) - isoDate(start)) / 86400000));
}

export function cityLabel(t, code, area) {
  const city = getLocationLabel(t, getLocationKey(code) || code);
  return area ? t('lostFound.cityArea', { city, area }) : city;
}
