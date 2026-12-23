import './ReportDialog.css';
import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { REPORT_REASONS } from '../../constants/reportReasons';
import useDialogFocus from '../../hooks/useDialogFocus';
import { errorText, toErrorState } from '../../utils/errorState';

// Asks why something is being reported, so staff can sort scams and protected species from the rest.
// `onSubmit({reason, details})` sends it; the dialog closes once it resolves.
export default function ReportDialog({ title, onSubmit, onClose }) {
  const { t } = useTranslation();
  const dialogRef = useRef(null);
  const [reason, setReason] = useState('');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const titleId = useId();
  const detailsId = useId();
  useDialogFocus(dialogRef, () => !busy && onClose());

  const submit = async (event) => {
    event.preventDefault();
    if (!reason) {
      setError({ key: 'reportDialog.chooseReason' });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onSubmit({ reason, details: details.trim() });
    } catch (caught) {
      setError(toErrorState(caught, 'reportDialog.error'));
      setBusy(false);
    }
  };

  return (
    <div className="report-dialog-backdrop" onMouseDown={(event) => event.target === event.currentTarget && !busy && onClose()}>
      <div ref={dialogRef} className="report-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <form onSubmit={submit}>
          <h2 id={titleId}>{title}</h2>
          <fieldset>
            <legend>{t('reportDialog.why')}</legend>
            {REPORT_REASONS.map((code) => (
              <label key={code} className="report-dialog-option">
                <input type="radio" name="report-reason" value={code} checked={reason === code} onChange={() => setReason(code)} />
                <span>{t(`reportReasons.${code}`)}</span>
              </label>
            ))}
          </fieldset>
          <label htmlFor={detailsId} className="report-dialog-label">{t('reportDialog.details')}</label>
          <textarea id={detailsId} value={details} onChange={(event) => setDetails(event.target.value)} rows={3} maxLength={1000} />
          <p className="report-dialog-note">{t('reportDialog.note')}</p>
          {error && <p role="alert" className="report-dialog-error">{errorText(t, error)}</p>}
          <div className="report-dialog-actions">
            <button type="button" className="report-dialog-button" onClick={onClose} disabled={busy}>{t('reportDialog.cancel')}</button>
            <button type="submit" className="report-dialog-button is-primary" disabled={busy}>{t('reportDialog.send')}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
