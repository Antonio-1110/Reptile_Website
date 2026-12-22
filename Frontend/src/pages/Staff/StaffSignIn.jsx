import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getTwoFactorStatus, startTwoFactorSetup, verifyTwoFactor } from '../../api/staffApi';
import { qrCodePath } from '../../utils/expoLabels';
import { errorText, toErrorState } from '../../utils/errorState';

// The staff page's second sign-in step: an authenticator app code. The first visit sets the app up
// (scan the QR code or type the key); after that each visit only asks for the current code.
export default function StaffSignIn({ onVerified }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState(null);
  const [setup, setSetup] = useState(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    getTwoFactorStatus()
      .then((result) => {
        if (!result.required) onVerified();
        else setStatus(result);
      })
      .catch((caught) => setError(toErrorState(caught, 'staff.loadError')));
  }, [onVerified]);

  const begin = async () => {
    setBusy(true);
    setError(null);
    try {
      setSetup(await startTwoFactorSetup());
    } catch (caught) {
      setError(toErrorState(caught, 'staff.actionError'));
    } finally {
      setBusy(false);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await verifyTwoFactor(code);
      onVerified();
    } catch (caught) {
      setError(toErrorState(caught, 'staff.actionError'));
      setBusy(false);
    }
  };

  const needsSetup = status && !status.set_up && !setup;
  const qr = setup ? qrCodePath(setup.uri, 4) : null;

  return (
    <section className="staff-signin" aria-labelledby="staff-signin-title">
      <h1 id="staff-signin-title">{t('staff.signIn.title')}</h1>
      {!status && !error && <p role="status">{t('staff.loading')}</p>}
      {needsSetup && (
        <>
          <p>{t('staff.signIn.setupIntro')}</p>
          <button type="button" className="staff-button is-primary" onClick={begin} disabled={busy}>{t('staff.signIn.setupStart')}</button>
        </>
      )}
      {setup && (
        <div className="staff-signin-setup">
          <p>{t('staff.signIn.scan')}</p>
          <svg className="staff-qr" viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label={t('staff.signIn.qrLabel')}>
            <rect width={qr.size} height={qr.size} fill="#fff" />
            <path d={qr.d} fill="#000" />
          </svg>
          <p>{t('staff.signIn.typeKey')} <code className="staff-secret">{setup.secret}</code></p>
        </div>
      )}
      {status && (status.set_up || setup) && (
        <form onSubmit={submit} className="staff-signin-form">
          <label htmlFor="staff-code">{t('staff.signIn.codeLabel')}</label>
          <input
            id="staff-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9 ]{6,7}"
            maxLength={7}
            value={code}
            onChange={(event) => setCode(event.target.value)}
            required
          />
          <button type="submit" className="staff-button is-primary" disabled={busy}>{t('staff.signIn.confirm')}</button>
        </form>
      )}
      {error && <p role="alert" className="staff-error">{errorText(t, error)}</p>}
    </section>
  );
}
