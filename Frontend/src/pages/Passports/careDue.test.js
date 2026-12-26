import { describe, expect, it } from 'vitest';
import { dueBadges } from './careDue';

const t = (key) => key;

describe('dueBadges', () => {
  it('shows a badge for each care task due today or earlier', () => {
    expect(dueBadges(t, { feed_due: '2027-01-01', weigh_due: '2027-01-05' }, '2027-01-05'))
      .toEqual(['careReminders.feedDue', 'careReminders.weighDue']);
  });

  it('shows nothing when nothing is due yet or no reminder is set', () => {
    expect(dueBadges(t, { feed_due: '2027-01-06', weigh_due: null }, '2027-01-05')).toEqual([]);
  });
});
