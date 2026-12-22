import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { lineSignIn } from '../../api/authApi';
import { safeNextPath } from '../../utils/nextPath';
import { lineRedirectUri, readLineCallback } from '../../utils/lineLogin';
import '../SignInPage.css';

// Where LINE sends people back after LINE Login (registered as the channel's callback URL).
export default function LineCallbackPage() {
  const { t } = useTranslation();
  const [error, setError] = useState('');
  const started = useRef(false);

  useEffect(() => {
    // A code works once; StrictMode's double effect must not send it twice.
    if (started.current) return;
    started.current = true;
    const result = readLineCallback(window.location.search);
    const next = safeNextPath(`?next=${encodeURIComponent(result.next)}`);
    if (result.error) {
      setError(t(result.error === 'denied' ? 'lineLogin.cancelled' : 'lineLogin.invalid'));
      return;
    }
    lineSignIn({ code: result.code, redirectUri: lineRedirectUri(), nonce: result.nonce })
      .then(({ created }) => {
        // A full load, like the sign-in page, so every page starts from the new session. A new account's
        // username came from the LINE display name, so it gets the chance to pick another.
        window.location.replace(created ? `/choose-username?next=${encodeURIComponent(next)}` : next);
      })
      .catch((failure) => setError(failure.message || t('auth.genericError')));
  }, [t]);

  return (
    <div className="authPage">
      <div className="authCard">
        <h1 className="authTitle">{t('lineLogin.title')}</h1>
        {error ? (
          <>
            <p className="authFormError" role="alert">{error}</p>
            <p className="authSwitch"><Link to="/signin">{t('lineLogin.backToSignIn')}</Link></p>
          </>
        ) : (
          <p className="authSubtitle" role="status">{t('lineLogin.working')}</p>
        )}
      </div>
    </div>
  );
}
