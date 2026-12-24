import { ageParts, daysSince } from '../../api/passportsApi';
import { sexWordKey } from '../../utils/expoLabels';

// The sex in plain words ("Male", "公"). Keepers' shorthand (1.0, 0.1, 0.0.1) confused buyers, so it is
// kept only on the printed expo labels, where breeders expect it.
export function sexLabel(t, code) {
  return t(`passports.sexes.${sexWordKey(code)}`);
}

export function ageLabel(t, hatchDate, now) {
  const age = ageParts(hatchDate, now);
  if (!age) return '';
  return age.unit === 'months' ? t('passports.ageMonths', { count: age.count }) : t('passports.ageYears', { count: age.count });
}

export function lastFedLabel(t, lastFed, now) {
  const days = daysSince(lastFed, now);
  if (days === null) return t('passports.neverFed');
  return t('passports.lastFed', { when: days === 0 ? t('passports.today') : t('passports.daysAgo', { count: days }) });
}

export function displayName(t, passport) {
  return passport.name || t('passports.unnamed');
}

export function entryPayload(values) {
  return {
    kind: values.kind,
    date: values.date,
    food: values.food.trim(),
    note: values.note.trim(),
    ...(values.kind === 'weight' ? { weight_grams: values.weightGrams } : {}),
  };
}

// The food stays from one entry to the next: a breeder feeds the same thing all evening.
export function emptyEntry(today, previous = {}) {
  return { kind: 'fed', date: today, maxDate: today, food: previous.food || '', weightGrams: '', note: '' };
}
