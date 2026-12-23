import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { dismissAccountReports, getReports, moderateListing, moderateWanted } from '../../../api/staffApi';
import { errorText } from '../../../utils/errorState';
import useStaffLoad, { runAction } from '../useStaffLoad';
import { ListingSummary, ReasonAction, StaffState, When } from './StaffParts';

function ReportList({ reports }) {
  const { t } = useTranslation();
  return (
    <ul className="staff-report-list">
      {reports.map((report) => (
        <li key={report.id}>
          <span className="staff-tag">{t(`reportReasons.${report.reason}`)}</span>{' '}
          <strong>{report.reporter}</strong> · <When value={report.created_at} />
          {report.details && <p className="staff-quote">{report.details}</p>}
        </li>
      ))}
    </ul>
  );
}

// Pending reports, one card per reported listing or account, most reporters first.
export default function StaffReports() {
  const { t } = useTranslation();
  const state = useStaffLoad(useCallback(() => getReports(), []));
  const [errors, setErrors] = useState({});
  const rows = state.data || [];

  const act = (key, action) => runAction(action, {
    onDone: () => state.reload(),
    onError: (error) => setErrors((current) => ({ ...current, [key]: error })),
  });

  return (
    <section aria-labelledby="staff-reports-title">
      <h1 id="staff-reports-title">{t('staff.sections.reports')}</h1>
      <p className="staff-intro">{t('staff.reports.intro')}</p>
      <StaffState state={state} empty={t('staff.reports.empty')} isEmpty={rows.length === 0} />
      <ul className="staff-cards">
        {rows.map((row) => {
          const key = row.kind === 'listing' ? `${row.listing.type}-${row.listing.id}`
            : row.kind === 'wanted' ? `wanted-${row.wanted.id}` : `account-${row.account.id}`;
          return (
            <li key={key} className="staff-card">
              <p className="staff-meta">{t('staff.reports.count', { count: row.reports.length })}</p>
              {row.kind === 'listing' && <ListingSummary listing={row.listing} />}
              {row.kind === 'wanted' && (
                <div>
                  <p>
                    {t('siteExtras.wantedReport.staffLabel')} <Link to={`/wanted/${row.wanted.id}`}>{row.wanted.title}</Link>
                    {' · '}<Link to={`/staff/accounts/${row.wanted.buyer_id}`}>{row.wanted.buyer}</Link>
                    {row.wanted.is_hidden && <> <span className="staff-tag">{t('siteExtras.wantedReport.hidden')}</span></>}
                  </p>
                  {row.wanted.description && <p className="staff-quote">{row.wanted.description}</p>}
                </div>
              )}
              {row.kind === 'account' && (
                <p>{t('staff.reports.account')} <Link to={`/staff/accounts/${row.account.id}`}>{row.account.username}</Link></p>
              )}
              <ReportList reports={row.reports} />
              <div className="staff-actions">
                {row.kind === 'wanted' && (
                  <>
                    <ReasonAction label={t('staff.reports.hide')} danger onConfirm={(reason) => act(key, () => moderateWanted(row.wanted.id, 'hide', reason))} />
                    <ReasonAction label={t('staff.reports.dismiss')} onConfirm={(reason) => act(key, () => moderateWanted(row.wanted.id, 'dismiss', reason))} />
                  </>
                )}
                {row.kind === 'listing' && (
                  <>
                    <ReasonAction label={t('staff.reports.hideWarn')} requireReason danger onConfirm={(reason) => act(key, () => moderateListing(row.listing, 'hide_warn', reason))} />
                    <ReasonAction label={t('staff.reports.hide')} danger onConfirm={(reason) => act(key, () => moderateListing(row.listing, 'hide', reason))} />
                    <ReasonAction label={t('staff.reports.dismiss')} onConfirm={(reason) => act(key, () => moderateListing(row.listing, 'dismiss', reason))} />
                  </>
                )}
                {row.kind === 'account' && (
                  <>
                    <Link className="staff-button" to={`/staff/accounts/${row.account.id}`}>{t('staff.reports.openAccount')}</Link>
                    <ReasonAction label={t('staff.reports.dismiss')} onConfirm={(reason) => act(key, () => dismissAccountReports(row.account.id, reason))} />
                  </>
                )}
              </div>
              {errors[key] && <p role="alert" className="staff-error">{errorText(t, errors[key])}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
