import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { getAuditLog } from '../../../api/staffApi';
import useStaffLoad from '../useStaffLoad';
import { StaffState, When } from './StaffParts';

// Every staff action, newest first: who did what to whom, and why.
export default function StaffAudit() {
  const { t } = useTranslation();
  const state = useStaffLoad(useCallback(() => getAuditLog(), []));
  const rows = state.data || [];
  return (
    <section aria-labelledby="staff-audit-title">
      <h1 id="staff-audit-title">{t('staff.sections.audit')}</h1>
      <p className="staff-intro">{t('staff.audit.intro')}</p>
      <StaffState state={state} empty={t('staff.audit.empty')} isEmpty={rows.length === 0} />
      <ul className="staff-log">
        {rows.map((item) => (
          <li key={item.id}>
            <When value={item.created_at} /> · <strong>{item.actor || t('staff.audit.system')}</strong> · {item.summary}
            {item.reason && <p className="staff-quote">{item.reason}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
