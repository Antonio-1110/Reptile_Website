import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { listingAction, searchListings } from '../../../api/staffApi';
import useDebouncedValue from '../../../hooks/useDebouncedValue';
import { errorText } from '../../../utils/errorState';
import useStaffLoad, { runAction } from '../useStaffLoad';
import { ListingSummary, ReasonAction, StaffState } from './StaffParts';

// Find any listing (hidden ones too) to hide, unhide or make a staff pick.
export default function StaffListings() {
  const { t } = useTranslation();
  const [query, setQuery] = useState('');
  const [type, setType] = useState('');
  const [filter, setFilter] = useState('');
  const q = useDebouncedValue(query.trim(), 300);
  const state = useStaffLoad(useCallback(
    () => searchListings({ q, type, hidden: filter === 'hidden' ? 1 : '', picks: filter === 'picks' ? 1 : '' }),
    [q, type, filter],
  ));
  const [errors, setErrors] = useState({});
  const rows = state.data || [];

  const act = (listing, action, reason) => runAction(() => listingAction(listing, action, reason), {
    onDone: (updated) => state.setData(rows.map((row) => (row.type === updated.type && row.id === updated.id ? updated : row))),
    onError: (error) => setErrors((current) => ({ ...current, [`${listing.type}-${listing.id}`]: error })),
  });

  return (
    <section aria-labelledby="staff-listings-title">
      <h1 id="staff-listings-title">{t('staff.sections.listings')}</h1>
      <div className="staff-filters">
        <label>
          <span>{t('staff.search')}</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder={t('staff.listings.searchHint')} />
        </label>
        <label>
          <span>{t('staff.listings.type')}</span>
          <select value={type} onChange={(event) => setType(event.target.value)}>
            <option value="">{t('staff.all')}</option>
            <option value="live_animal">{t('staff.listings.animals')}</option>
            <option value="equipment">{t('staff.listings.equipment')}</option>
          </select>
        </label>
        <label>
          <span>{t('staff.listings.show')}</span>
          <select value={filter} onChange={(event) => setFilter(event.target.value)}>
            <option value="">{t('staff.all')}</option>
            <option value="hidden">{t('staff.listings.onlyHidden')}</option>
            <option value="picks">{t('staff.listings.onlyPicks')}</option>
          </select>
        </label>
      </div>
      <StaffState state={state} empty={t('staff.listings.empty')} isEmpty={rows.length === 0} />
      <ul className="staff-cards">
        {rows.map((listing) => {
          const key = `${listing.type}-${listing.id}`;
          return (
            <li key={key} className="staff-card">
              <ListingSummary listing={listing} />
              <div className="staff-actions">
                {listing.is_hidden
                  ? <ReasonAction label={t('staff.listings.unhide')} onConfirm={(reason) => act(listing, 'unhide', reason)} />
                  : <ReasonAction label={t('staff.listings.hide')} danger onConfirm={(reason) => act(listing, 'hide', reason)} />}
                <button type="button" className="staff-button" onClick={() => act(listing, listing.is_staff_pick ? 'unpick' : 'pick')}>
                  {listing.is_staff_pick ? t('staff.listings.unpick') : t('staff.listings.pick')}
                </button>
              </div>
              {errors[key] && <p role="alert" className="staff-error">{errorText(t, errors[key])}</p>}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
