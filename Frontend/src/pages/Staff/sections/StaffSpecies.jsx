import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { decideSpeciesRequest, getSpeciesRequests } from '../../../api/staffApi';
import { getSpecies } from '../../../api/listingsApi';
import { errorText } from '../../../utils/errorState';
import useStaffLoad, { runAction } from '../useStaffLoad';
import { ReasonAction, StaffState, When } from './StaffParts';

// Species that sellers typed which aren't in the list yet. Their listings stay unpublished until
// staff add the species, merge it into an existing one, or reject it.
export default function StaffSpecies() {
  const { t } = useTranslation();
  const state = useStaffLoad(useCallback(() => getSpeciesRequests(), []));
  const [species, setSpecies] = useState([]);
  const [names, setNames] = useState({});
  const [targets, setTargets] = useState({});
  const [errors, setErrors] = useState({});
  const rows = state.data || [];

  useEffect(() => {
    getSpecies().then(setSpecies).catch(() => {});
  }, []);

  const act = (id, body) => runAction(() => decideSpeciesRequest(id, body), {
    onDone: () => state.reload(),
    onError: (error) => setErrors((current) => ({ ...current, [id]: error })),
  });

  return (
    <section aria-labelledby="staff-species-title">
      <h1 id="staff-species-title">{t('staff.sections.species')}</h1>
      <p className="staff-intro">{t('staff.species.intro')}</p>
      <StaffState state={state} empty={t('staff.species.empty')} isEmpty={rows.length === 0} />
      <ul className="staff-cards">
        {rows.map((item) => (
          <li key={item.id} className="staff-card">
            <h2 className="staff-card-title">{item.name}</h2>
            <p className="staff-meta">{t('staff.species.waiting', { count: item.listing_count })} · <When value={item.created_at} /></p>
            {item.match && <p className="staff-callout">{t('staff.species.match', { name: item.match })}</p>}
            <div className="staff-filters">
              <label>
                <span>{t('staff.species.nameAs')}</span>
                <input value={names[item.id] ?? item.name} onChange={(event) => setNames((current) => ({ ...current, [item.id]: event.target.value }))} />
              </label>
              <button type="button" className="staff-button is-primary" onClick={() => act(item.id, { decision: 'new', name: names[item.id] ?? item.name })}>{t('staff.species.addNew')}</button>
            </div>
            <div className="staff-filters">
              <label>
                <span>{t('staff.species.mergeInto')}</span>
                <select value={targets[item.id] ?? ''} onChange={(event) => setTargets((current) => ({ ...current, [item.id]: event.target.value }))}>
                  <option value="">{t('staff.species.chooseSpecies')}</option>
                  {species.map((option) => <option key={option.id} value={option.id}>{option.name}</option>)}
                </select>
              </label>
              <button type="button" className="staff-button" disabled={!targets[item.id]} onClick={() => act(item.id, { decision: 'existing', species: Number(targets[item.id]) })}>{t('staff.species.merge')}</button>
            </div>
            <div className="staff-actions">
              <ReasonAction label={t('staff.species.reject')} requireReason danger onConfirm={(reason) => act(item.id, { decision: 'reject', reason })} />
            </div>
            {errors[item.id] && <p role="alert" className="staff-error">{errorText(t, errors[item.id])}</p>}
          </li>
        ))}
      </ul>
    </section>
  );
}
