import './GoogleSignInButton.css';
import './LineSignInButton.css';
import { useTranslation } from 'react-i18next';
import { buildLineLoginUrl, lineLoginEnabled } from '../../utils/lineLogin';

// LINE's own green "Log in with LINE" style. Hidden when the site has no LINE Login channel.
export default function LineSignInButton({ next = '/', link = false, disabled = false, label, showDivider = false }) {
  const { t, i18n } = useTranslation();
  if (!lineLoginEnabled()) return null;
  const start = () => {
    window.location.assign(buildLineLoginUrl({ next, link, language: i18n.language }));
  };
  const button = (
    <button type="button" className="lineSignInButton" onClick={start} disabled={disabled}>
      <span className="lineSignInMark" aria-hidden="true">LINE</span>
      <span>{label || t('lineLogin.continue')}</span>
    </button>
  );
  if (!showDivider) return button;
  return (
    <div className="googleSignIn">
      <p className="googleSignInDivider"><span>{t('signInOptions.or')}</span></p>
      {button}
    </div>
  );
}
