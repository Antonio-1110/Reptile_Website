import { useId, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { formatDateTime, formatMoney } from '../../../utils/auctionFormat';
import { errorText } from '../../../utils/errorState';

// Loading, error and empty states shared by every staff list.
export function StaffState({ state, empty, isEmpty }) {
  const { t } = useTranslation();
  if (state.error) {
    return (
      <p role="alert" className="staff-error">
        {errorText(t, state.error)}{' '}
        <button type="button" className="staff-button" onClick={state.reload}>{t('staff.retry')}</button>
      </p>
    );
  }
  if (state.data === null) return <p role="status" className="staff-status">{t('staff.loading')}</p>;
  if (isEmpty) return <p className="staff-empty">{empty}</p>;
  return null;
}

// A button that asks for a reason (and a second click) before acting, so a stray tap can't suspend
// someone. The reason goes into the audit log, and to the user where the action tells them.
export function ReasonAction({ label, confirmLabel, onConfirm, requireReason = false, danger = false, disabled = false }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const id = useId();

  if (!open) {
    return (
      <button type="button" className={`staff-button${danger ? ' is-danger' : ''}`} onClick={() => setOpen(true)} disabled={disabled}>
        {label}
      </button>
    );
  }
  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    const done = await onConfirm(reason.trim());
    setBusy(false);
    if (done !== false) {
      setOpen(false);
      setReason('');
    }
  };
  return (
    <form className="staff-reason" onSubmit={submit}>
      <label htmlFor={id}>{requireReason ? t('staff.reasonRequired') : t('staff.reasonOptional')}</label>
      <textarea id={id} value={reason} onChange={(event) => setReason(event.target.value)} rows={2} maxLength={1000} required={requireReason} autoFocus />
      <div className="staff-actions">
        <button type="submit" className={`staff-button${danger ? ' is-danger' : ' is-primary'}`} disabled={busy}>{confirmLabel || label}</button>
        <button type="button" className="staff-button" onClick={() => setOpen(false)} disabled={busy}>{t('staff.cancel')}</button>
      </div>
    </form>
  );
}

export function ListingSummary({ listing }) {
  const { t, i18n } = useTranslation();
  const href = listing.type === 'equipment' ? `/equipment/${listing.id}` : `/posts/${listing.id}`;
  return (
    <div className="staff-listing">
      {listing.image ? <img src={listing.image} alt="" className="staff-thumb" loading="lazy" /> : <span className="staff-thumb" aria-hidden="true" />}
      <div>
        <Link to={href} className="staff-listing-title">{listing.title}</Link>
        <p className="staff-meta">
          {listing.price != null ? formatMoney(listing.price, 'TWD', i18n.resolvedLanguage) : t('staff.noPrice')}
          {' · '}
          <Link to={`/staff/accounts/${listing.seller.id}`}>{listing.seller.username}</Link>
          {!listing.seller.is_active && <span className="staff-tag is-danger">{t('staff.suspended')}</span>}
          {listing.is_hidden && <span className="staff-tag">{t('staff.hidden')}</span>}
          {listing.is_staff_pick && <span className="staff-tag is-good">{t('staff.pick')}</span>}
        </p>
        <p className="staff-meta">{formatDateTime(new Date(listing.created_at), i18n.resolvedLanguage)}</p>
      </div>
    </div>
  );
}

export function When({ value }) {
  const { i18n } = useTranslation();
  if (!value) return null;
  return <time dateTime={value}>{formatDateTime(new Date(value), i18n.resolvedLanguage)}</time>;
}
