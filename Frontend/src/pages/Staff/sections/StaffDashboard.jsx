import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getDashboard } from '../../../api/staffApi';
import useStaffLoad from '../useStaffLoad';
import { StaffState } from './StaffParts';

const QUEUES = [
  ['reports', '/staff/reports'],
  ['species_requests', '/staff/species'],
  ['permits', '/staff/permits', 'protectedSpecies.staff.queue'],
  ['applications', '/staff/applications'],
  ['payments', '/staff/money'],
  ['payouts', '/staff/money'],
  ['disputes', '/staff/money'],
  ['shill_flags', '/staff/shill-flags'],
];

// A bar per day for the last 30 days, scaled to the busiest day.
function DailyBars({ label, series }) {
  const { t } = useTranslation();
  const max = Math.max(1, ...series.map((row) => row.count));
  const total = series.reduce((sum, row) => sum + row.count, 0);
  return (
    <figure className="staff-chart">
      <figcaption>{label} <span className="staff-meta">{t('staff.dashboard.last30', { count: total })}</span></figcaption>
      <div className="staff-bars" role="img" aria-label={t('staff.dashboard.chartLabel', { label, count: total })}>
        {series.map((row) => (
          <span key={row.day} className="staff-bar" style={{ height: `${(row.count / max) * 100}%` }} title={`${row.day}: ${row.count}`} />
        ))}
      </div>
    </figure>
  );
}

export default function StaffDashboard() {
  const { t } = useTranslation();
  const state = useStaffLoad(useCallback(() => getDashboard(), []));
  const data = state.data;
  return (
    <section aria-labelledby="staff-dashboard-title">
      <h1 id="staff-dashboard-title">{t('staff.sections.dashboard')}</h1>
      <StaffState state={state} />
      {data && (
        <>
          <h2>{t('staff.dashboard.queues')}</h2>
          <ul className="staff-tiles">
            {QUEUES.map(([key, to, labelKey]) => (
              <li key={key} className={data.queues[key] > 0 ? 'is-waiting' : undefined}>
                <Link to={to}>
                  <strong>{data.queues[key]}</strong>
                  <span>{t(labelKey || `staff.dashboard.queue.${key}`)}</span>
                </Link>
              </li>
            ))}
          </ul>
          <h2>{t('staff.dashboard.site')}</h2>
          <dl className="staff-stats">
            <div><dt>{t('staff.dashboard.accounts')}</dt><dd>{data.accounts.total}</dd></div>
            <div><dt>{t('staff.dashboard.newAccounts')}</dt><dd>{data.accounts.new_today} / {data.accounts.new_week}</dd></div>
            <div><dt>{t('staff.dashboard.commercial')}</dt><dd>{data.accounts.commercial}</dd></div>
            <div><dt>{t('staff.dashboard.suspended')}</dt><dd>{data.accounts.suspended}</dd></div>
            <div><dt>{t('staff.dashboard.forSale')}</dt><dd>{data.listings.for_sale}</dd></div>
            <div><dt>{t('staff.dashboard.newListings')}</dt><dd>{data.listings.new_today} / {data.listings.new_week}</dd></div>
            <div><dt>{t('staff.dashboard.hidden')}</dt><dd>{data.listings.hidden}</dd></div>
            <div><dt>{t('staff.dashboard.inquiries')}</dt><dd>{data.inquiries_week}</dd></div>
          </dl>
          <p className="staff-meta">{t('staff.dashboard.todayWeek')}</p>
          <div className="staff-charts">
            <DailyBars label={t('staff.dashboard.newAccountsChart')} series={data.series.accounts} />
            <DailyBars label={t('staff.dashboard.newListingsChart')} series={data.series.listings} />
          </div>
        </>
      )}
    </section>
  );
}
