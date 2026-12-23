import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { decidePermit, getPermits } from '../../../api/staffApi';
import { errorText } from '../../../utils/errorState';
import useStaffLoad, { runAction } from '../useStaffLoad';
import { ReasonAction, StaffState, When } from './StaffParts';

// Listings of species that need a permit (post/protected.py): staff check the number the seller gave
// with the issuing office before the listing goes on the marketplace.
export default function StaffPermits() {
  const { t } = useTranslation();
  const state = useStaffLoad(useCallback(() => getPermits(), []));
  const [errors, setErrors] = useState({});
  const rows = state.data || [];

  const act = (id, body) => runAction(() => decidePermit(id, body), {
    onDone: () => state.reload(),
    onError: (error) => setErrors((current) => ({ ...current, [id]: error })),
  });

  return (
    <section aria-labelledby="staff-permits-title">
      <h1 id="staff-permits-title">{t('protectedSpecies.staff.section')}</h1>
      <p className="staff-intro">{t('protectedSpecies.staff.intro')}</p>
      <StaffState state={state} empty={t('protectedSpecies.staff.empty')} isEmpty={rows.length === 0} />
      <ul className="staff-cards">
        {rows.map((item) => (
          <li key={item.id} className="staff-card">
            <h2 className="staff-card-title"><Link to={`/posts/${item.id}`}>{item.title}</Link></h2>
            <p className="staff-meta">{item.species} · @{item.seller.username} · <When value={item.created_at} /></p>
            <p className="staff-callout">{t('protectedSpecies.staff.number', { number: item.permit_number })}</p>
            {item.rule_note && <p className="staff-meta">{item.rule_note}</p>}
            <div className="staff-actions">
              <button type="button" className="staff-button is-primary" onClick={() => act(item.id, { decision: 'approve' })}>{t('protectedSpecies.staff.approve')}</button>
              <ReasonAction label={t('protectedSpecies.staff.reject')} requireReason danger onConfirm={(reason) => act(item.id, { decision: 'reject', reason })} />
            </div>
            {errors[item.id] && <p role="alert" className="staff-error">{errorText(t, errors[item.id])}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
