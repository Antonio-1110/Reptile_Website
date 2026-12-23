import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { decideApplication, getApplications } from '../../../api/staffApi';
import { errorText } from '../../../utils/errorState';
import useStaffLoad, { runAction } from '../useStaffLoad';
import { ReasonAction, StaffState, When } from './StaffParts';

// Requests for a Commercial or Pro plan from the "Sell on Reptilian" page.
export default function StaffApplications() {
  const { t } = useTranslation();
  const state = useStaffLoad(useCallback(() => getApplications(), []));
  const [errors, setErrors] = useState({});
  const rows = state.data || [];

  const act = (id, decision, reason) => runAction(() => decideApplication(id, decision, reason), {
    onDone: () => state.reload(),
    onError: (error) => setErrors((current) => ({ ...current, [id]: error })),
  });

  return (
    <section aria-labelledby="staff-applications-title">
      <h1 id="staff-applications-title">{t('staff.sections.applications')}</h1>
      <StaffState state={state} empty={t('staff.applications.empty')} isEmpty={rows.length === 0} />
      <ul className="staff-cards">
        {rows.map((item) => (
          <li key={item.id} className="staff-card">
            <h2 className="staff-card-title">{item.shop_name || item.account.username}</h2>
            <p className="staff-meta">
              <Link to={`/staff/accounts/${item.account.id}`}>{item.account.username}</Link>
              {' · '}{t('staff.applications.wants', { plan: t(`staff.plans.${item.plan}`) })}
              {' · '}<When value={item.created_at} />
            </p>
            {item.animals && <><h3 className="staff-label">{t('staff.applications.animals')}</h3><p className="staff-quote">{item.animals}</p></>}
            {item.links && <><h3 className="staff-label">{t('staff.applications.links')}</h3><p className="staff-quote">{item.links}</p></>}
            <div className="staff-actions">
              <button type="button" className="staff-button is-primary" onClick={() => act(item.id, 'approve')}>{t('staff.applications.approve')}</button>
              <ReasonAction label={t('staff.applications.decline')} requireReason danger onConfirm={(reason) => act(item.id, 'decline', reason)} />
            </div>
            {errors[item.id] && <p role="alert" className="staff-error">{errorText(t, errors[item.id])}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
