import { describe, expect, it } from 'vitest';
import { ageParts, daysSince, passportPayload, todayIso } from './passportsApi';

describe('passport helpers', () => {
  it('counts whole days since the last feeding', () => {
    const now = new Date(2026, 11, 23, 21, 30);
    expect(daysSince('2026-12-23', now)).toBe(0);
    expect(daysSince('2026-12-18', now)).toBe(5);
    expect(daysSince(null, now)).toBeNull();
  });

  it('gives the age in months under two years, then in years', () => {
    const now = new Date(2026, 11, 23);
    expect(ageParts('2026-06-24', now)).toEqual({ unit: 'months', count: 5 });
    expect(ageParts('2026-06-23', now)).toEqual({ unit: 'months', count: 6 });
    expect(ageParts('2023-01-01', now)).toEqual({ unit: 'years', count: 3 });
  });

  it('formats today in local time', () => {
    expect(todayIso(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });

  it('sends blank choices as null so clearing a field clears it', () => {
    const payload = passportPayload({
      name: ' BP-1 ', species: '', sex: '1.0', genetics: '', hatchDate: '', sire: '', dam: 'ABCDEFGH',
      sireNote: ' imported ', damNote: '', originNote: '', careNotes: '', listing: '', isPublic: true, iBredThis: true,
    });
    expect(payload).toMatchObject({ name: 'BP-1', species: null, hatch_date: null, sire: null, dam: 'ABCDEFGH', sire_note: 'imported', listing: null });
  });
});
