import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { checkRelatedness } from '../../api/keeperToolsApi';
import { displayName } from './passportFormat';

const TONES = { too_close: 'clay', close: 'amber', some: 'amber', ok: 'moss' };

// Before pairing two of the keeper's animals: how closely related they are, from the parents recorded
// on their passports. Siblings and parent-offspring pairs are flagged as too close.
export default function PairingCheck({ passports }) {
  const { t } = useTranslation();
  const males = passports.filter((passport) => passport.sex !== '0.1');
  const females = passports.filter((passport) => passport.sex !== '1.0');
  const [sire, setSire] = useState('');
  const [dam, setDam] = useState('');
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [checking, setChecking] = useState(false);

  if (males.length === 0 || females.length === 0) return null;

  const check = async (event) => {
    event.preventDefault();
    setError('');
    setResult(null);
    if (!sire || !dam) {
      setError(t('pairingCheck.pickBoth'));
      return;
    }
    setChecking(true);
    try {
      setResult(await checkRelatedness(sire, dam));
    } catch (caught) {
      setError(caught.message);
    } finally {
      setChecking(false);
    }
  };

  const option = (passport) => <option key={passport.code} value={passport.code}>{displayName(t, passport)} ({passport.code})</option>;
  const percent = result ? Math.round(result.coefficient * 1000) / 10 : 0;

  return (
    <section className="tool-card pairing-check" aria-labelledby="pairing-check">
      <h2 id="pairing-check">{t('pairingCheck.title')}</h2>
      <p>{t('pairingCheck.hint')}</p>
      <form className="tool-form" onSubmit={check} noValidate>
        <div className="tool-form-row">
          <label>
            {t('pairingCheck.sire')}
            <select value={sire} onChange={(event) => setSire(event.target.value)}>
              <option value="">{t('pairingCheck.choose')}</option>
              {males.map(option)}
            </select>
          </label>
          <label>
            {t('pairingCheck.dam')}
            <select value={dam} onChange={(event) => setDam(event.target.value)}>
              <option value="">{t('pairingCheck.choose')}</option>
              {females.map(option)}
            </select>
          </label>
        </div>
        {error && <p className="tool-error" role="alert">{error}</p>}
        <div className="tool-actions">
          <button type="submit" disabled={checking}>{checking ? t('pairingCheck.checking') : t('pairingCheck.check')}</button>
        </div>
      </form>
      {result && (
        <div className="tool-card tool-tint pairing-check-result" data-tone={TONES[result.level]} role="status">
          <h3>{t(`pairingCheck.levels.${result.level}`)}</h3>
          <p>
            {result.relation ? `${t(`pairingCheck.relations.${result.relation}`)} · ` : ''}
            {t('pairingCheck.coefficient', { percent })}
          </p>
          <p>{t(`pairingCheck.advice.${result.level}`)}</p>
          {result.sharedAncestors.length > 0 && (
            <p>
              {t('pairingCheck.shared')}{' '}
              {result.sharedAncestors.map((ancestor, index) => (
                <span key={ancestor.code}>{index > 0 && t('pairingCheck.listSeparator')}<Link to={`/passports/${ancestor.code}`}>{ancestor.name || ancestor.code}</Link></span>
              ))}
              {result.hiddenAncestors > 0 && ` ${t('pairingCheck.hidden', { count: result.hiddenAncestors })}`}
            </p>
          )}
          <p className="tool-meta">{t('pairingCheck.basis')}</p>
        </div>
      )}
    </section>
  );
}
