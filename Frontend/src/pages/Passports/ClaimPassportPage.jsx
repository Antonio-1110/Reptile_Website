import '../Tools/ToolPage.css';
import './Passports.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { isLoggedIn } from '../../api/authApi';
import { claimPassport, previewClaim } from '../../api/passportsApi';
import { SpeciesTile } from '../../components/art/ReptileArt';
import SceneArt from '../../components/art/SceneArt';
import EmptyState from '../../components/ui/EmptyState';
import { getSpeciesLabel } from '../../constants/species';
import usePageMeta from '../../hooks/usePageMeta';
import { errorText, toErrorState } from '../../utils/errorState';
import { displayName, sexLabel } from './passportFormat';

// The buyer opens the seller's hand-over link (or scans its QR code) and accepts the passport.
export default function ClaimPassportPage({ token }) {
  const { t } = useTranslation();
  const location = useLocation();
  usePageMeta(t('passports.claimTitle'));
  const signedIn = isLoggedIn();
  const [preview, setPreview] = useState(null);
  const [error, setError] = useState(null);
  const [claiming, setClaiming] = useState(false);
  const [claimed, setClaimed] = useState(null);

  useEffect(() => {
    if (!signedIn) return undefined;
    let active = true;
    previewClaim(token)
      .then((loaded) => active && setPreview(loaded))
      .catch((caught) => active && setError(toErrorState(caught, 'passports.claimLoadError')));
    return () => { active = false; };
  }, [token, signedIn]);

  const accept = async () => {
    setClaiming(true);
    setError(null);
    try {
      setClaimed(await claimPassport(token));
    } catch (caught) {
      setError(toErrorState(caught, 'passports.claimLoadError'));
      setClaiming(false);
    }
  };

  return (
    <div className="tool-page">
      <div className="tool-page-inner tool-page-inner--narrow">
        <header className="passport-form-head" data-tone="teal">
          <div><h1>{t('passports.claimTitle')}</h1></div>
          <SceneArt scene="passports" />
        </header>
        {!signedIn && (
          <div className="tool-card">
            <p>{t('passports.claimSignIn')}</p>
            <div className="tool-actions">
              <Link className="tool-primary" to={`/signin?next=${encodeURIComponent(location.pathname)}`}>{t('passports.claimSignInAction')}</Link>
            </div>
          </div>
        )}
        {signedIn && !preview && !error && <p role="status">{t('passports.loading')}</p>}
        {error && <EmptyState tone="error" title={errorText(t, error)} />}
        {preview && (
          <div className="tool-card passport-claim">
            <SpeciesTile name={preview.species_name} />
            <h2>{displayName(t, preview)}</h2>
            <div className="tool-meta">
              {preview.species_name && <span>{getSpeciesLabel(t, preview.species_name)}</span>}
              <span>{sexLabel(t, preview.sex)}</span>
              {preview.genetics && <span>{preview.genetics}</span>}
            </div>
            {claimed ? (
              <>
                <p className="tool-success" role="status">{t('passports.claimDone')}</p>
                <div className="tool-actions">
                  <Link className="tool-primary" to={`/passports/${claimed.code}`}>{t('passports.claimOpen')}</Link>
                </div>
              </>
            ) : preview.is_mine ? (
              <p>{t('passports.claimOwn')}</p>
            ) : (
              <>
                <p>{t('passports.claimIntro', { seller: `@${preview.from}` })}</p>
                <div className="tool-actions">
                  <button type="button" className="tool-primary" disabled={claiming} onClick={accept}>
                    {claiming ? t('passports.claimAccepting') : t('passports.claimAccept')}
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
