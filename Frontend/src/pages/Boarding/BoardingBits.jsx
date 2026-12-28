import { useTranslation } from 'react-i18next';
import { formatDate } from '../../utils/auctionFormat';
import { isoDate, nightsBetween } from './boarding';

export function GroupBadges({ groups }) {
  const { t } = useTranslation();
  return (
    <div className="boarding-groups">
      {groups.map((group) => <span key={group} className="tool-badge">{t(`boarding.groups.${group}`)}</span>)}
    </div>
  );
}

export function StayDates({ start, end }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  return <span>{t('boarding.dates', { start: formatDate(isoDate(start), language), end: formatDate(isoDate(end), language), count: nightsBetween(start, end) })}</span>;
}
