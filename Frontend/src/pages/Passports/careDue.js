// "Feeding due" / "Weighing due" badges for the keeper's list of animals.
export function dueBadges(t, passport, today) {
  const badges = [];
  if (passport.feed_due && passport.feed_due <= today) badges.push(t('careReminders.feedDue'));
  if (passport.weigh_due && passport.weigh_due <= today) badges.push(t('careReminders.weighDue'));
  return badges;
}
