import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { searchAccounts } from '../../../api/staffApi';
import useDebouncedValue from '../../../hooks/useDebouncedValue';
import useStaffLoad from '../useStaffLoad';
import { StaffState, When } from './StaffParts';

// Find an account by username, email or id.
export default function StaffAccounts() {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [suspended, setSuspended] = useState(false);
  const q = useDebouncedValue(query.trim(), 300);
  const state = useStaffLoad(useCallback(() => searchAccounts({ q, suspended: suspended ? 1 : '' }), [q, suspended]));
  const rows = state.data || [];
  return (
    <section aria-labelledby="staff-accounts-title">
      <h1 id="staff-accounts-title">{t('staff.sections.accounts')}</h1>
      <div className="staff-filters">
        <label>
          <span>{t('staff.search')}</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('staff.accounts.searchHint')} />
        </label>
        <label className="staff-check">
          <input type="checkbox" checked={suspended} onChange={(event) => setSuspended(event.target.checked)} />
          <span>{t('staff.accounts.onlySuspended')}</span>
        </label>
      </div>
      <StaffState state={state} empty={t('staff.accounts.empty')} isEmpty={rows.length === 0} />
      {rows.length > 0 && (
        <div className="staff-table-wrap">
          <table className="staff-table">
            <thead>
              <tr>
                <th scope="col">{t('staff.accounts.username')}</th>
                <th scope="col">{t('staff.accounts.email')}</th>
                <th scope="col">{t('staff.accounts.plan')}</th>
                <th scope="col">{t('staff.accounts.joined')}</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((account) => (
                <tr key={account.id}>
                  <td>
                    <Link to={`/staff/accounts/${account.id}`}>{account.username}</Link>
                    {account.is_staff && <span className="staff-tag">{t('staff.accounts.staff')}</span>}
                    {account.verified_seller && <span className="staff-tag is-good">{t('staff.accounts.verified')}</span>}
                    {!account.is_active && <span className="staff-tag is-danger">{t('staff.suspended')}</span>}
                  </td>
                  <td>{account.email}</td>
                  <td>{t(`staff.plans.${account.plan}`)}</td>
                  <td><When value={account.date_joined} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
