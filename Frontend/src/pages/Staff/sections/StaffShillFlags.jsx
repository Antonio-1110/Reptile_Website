import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { decideShillFlag, getShillFlags } from '../../../api/staffApi';
import { errorText } from '../../../utils/errorState';
import useStaffLoad, { runAction } from '../useStaffLoad';
import { ReasonAction, StaffState, When } from './StaffParts';

// Bidders whose pattern on one seller's auctions looks like shill bidding (auction/shill.py). A flag
// is a lead for a person to check, never proof: nothing happens to anyone until staff confirm it.
export default function StaffShillFlags() {
  const { t } = useTranslation();
  const state = useStaffLoad(useCallback(() => getShillFlags(), []));
  const [errors, setErrors] = useState({});
  const rows = state.data || [];

  const act = (id, decision, reason) => runAction(() => decideShillFlag(id, decision, reason), {
    onDone: () => state.reload(),
    onError: (error) => setErrors((current) => ({ ...current, [id]: error })),
  });

  return (
    <section aria-labelledby="staff-shill-title">
      <h1 id="staff-shill-title">{t('staff.sections.shillFlags')}</h1>
      <p className="staff-intro">{t('staff.shill.intro')}</p>
      <StaffState state={state} empty={t('staff.shill.empty')} isEmpty={rows.length === 0} />
      <ul className="staff-cards">
        {rows.map((flag) => (
          <li key={flag.id} className="staff-card">
            <p>
              {t('staff.shill.pair')}{' '}
              <Link to={`/staff/accounts/${flag.bidder_id}`}>{flag.bidder}</Link>{' → '}
              <Link to={`/staff/accounts/${flag.seller_id}`}>{flag.seller}</Link>
            </p>
            <p className="staff-meta">{t('staff.shill.score', { score: flag.score })} · <When value={flag.created_at} /></p>
            <ul className="staff-report-list">
              {Object.entries(flag.signals || {}).map(([signal, value]) => (
                <li key={signal}>{t(`staff.shill.signals.${signal}`, { value, defaultValue: `${signal}: ${value}` })}</li>
              ))}
            </ul>
            <div className="staff-actions">
              <ReasonAction label={t('staff.shill.confirm')} requireReason danger onConfirm={(reason) => act(flag.id, 'confirm', reason)} />
              <ReasonAction label={t('staff.shill.dismiss')} onConfirm={(reason) => act(flag.id, 'dismiss', reason)} />
            </div>
            {errors[flag.id] && <p role="alert" className="staff-error">{errorText(t, errors[flag.id])}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
