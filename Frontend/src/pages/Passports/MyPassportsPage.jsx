import '../Tools/ToolPage.css';
import './Passports.css';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getMyPassports, logForMany, todayIso } from '../../api/passportsApi';
import { SpeciesTile } from '../../components/art/ReptileArt';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import { getSpeciesLabel } from '../../constants/species';
import usePageMeta from '../../hooks/usePageMeta';
import { errorText, toErrorState } from '../../utils/errorState';
import { dueBadges } from './careDue';
import EntryFields from './EntryFields';
import PairingCheck from './PairingCheck';
import { displayName, emptyEntry, entryPayload, lastFedLabel, sexLabel } from './passportFormat';

function matches(passport, term) {
  if (!term) return true;
  const haystack = [passport.name, passport.code, passport.genetics, passport.species_name].join(' ').toLowerCase();
  return haystack.includes(term.toLowerCase());
}

// The keeper's animals: a feeding round sheet as much as a list. Tick the ones fed tonight and log
// it once for all of them.
export default function MyPassportsPage() {
  const { t } = useTranslation();
  usePageMeta(t('passports.title'));
  const [passports, setPassports] = useState(null);
  const [error, setError] = useState(null);
  const [term, setTerm] = useState('');
  const [selected, setSelected] = useState(() => new Set());
  const [entry, setEntry] = useState(() => emptyEntry(todayIso()));
  const [saving, setSaving] = useState(false);
  const [logError, setLogError] = useState('');
  const [logged, setLogged] = useState(0);

  const load = () => getMyPassports()
    .then(setPassports)
    .catch((caught) => setError(toErrorState(caught, 'passports.loadError')));

  useEffect(() => { load(); }, []);

  const shown = useMemo(() => (passports || []).filter((passport) => matches(passport, term)), [passports, term]);

  const toggle = (code) => setSelected((current) => {
    const next = new Set(current);
    if (next.has(code)) next.delete(code); else next.add(code);
    return next;
  });

  const submitLog = async (event) => {
    event.preventDefault();
    if (selected.size === 0) {
      setLogError(t('passports.pickSome'));
      return;
    }
    setSaving(true);
    setLogError('');
    setLogged(0);
    try {
      const result = await logForMany([...selected], entryPayload(entry));
      setLogged(result.logged);
      setSelected(new Set());
      setEntry(emptyEntry(todayIso(), entry));
      load();
    } catch (caught) {
      setLogError(caught.message || t('passports.logError'));
    } finally {
      setSaving(false);
    }
  };

  const picking = selected.size > 0;
  const today = todayIso();

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero
          title={t('passports.title')}
          lead={t('passports.intro')}
          scene="passports"
          tone="teal"
          actions={(
            <>
              <Link to="/passports/new">{t('passports.newPassport')}</Link>
              <Link to="/passports/clutch">{t('passports.newClutch')}</Link>
            </>
          )}
        />

        {error && <EmptyState tone="error" title={errorText(t, error)} />}
        {!error && passports === null && <p role="status">{t('passports.loading')}</p>}
        {passports?.length === 0 && (
          <EmptyState
            scene="passports"
            color="teal"
            title={t('passports.empty')}
            actions={<Link className="empty-state-primary" to="/passports/new">{t('passports.newPassport')}</Link>}
          >
            {t('passports.emptyBody')}
          </EmptyState>
        )}

        {passports?.length > 0 && (
          <>
            <div className="passport-list-tools">
              <label className="passport-search">
                <span>{t('passports.search')}</span>
                <input type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder={t('passports.searchPlaceholder')} />
              </label>
              <span className="tool-meta passport-count">{t('passports.count', { count: shown.length })}</span>
              <button type="button" onClick={() => setSelected(new Set(shown.map((passport) => passport.code)))}>{t('passports.selectAll')}</button>
              <button type="button" onClick={() => setSelected(new Set())}>{t('passports.selectNone')}</button>
            </div>

            <ul className="passport-grid">
              {shown.map((passport) => (
                <li key={passport.code} className={`tool-card passport-animal${selected.has(passport.code) ? ' is-selected' : ''}`}>
                  <div className="passport-animal-picture">
                    {passport.photo
                      ? <img src={passport.photo} alt="" loading="lazy" />
                      : <SpeciesTile name={passport.species_name} />}
                  </div>
                  <label className="passport-animal-pick">
                    <input
                      type="checkbox"
                      checked={selected.has(passport.code)}
                      onChange={() => toggle(passport.code)}
                      aria-label={t('passports.select', { name: displayName(t, passport) })}
                    />
                  </label>
                  <div className="passport-animal-body">
                    <Link to={`/passports/${passport.code}`} className="tool-card-link passport-animal-name">{displayName(t, passport)}</Link>
                    {passport.genetics && <span className="passport-animal-genes">{passport.genetics}</span>}
                    <div className="tool-meta">
                      <span>{sexLabel(t, passport.sex)}</span>
                      {passport.species_name && <span>{getSpeciesLabel(t, passport.species_name)}</span>}
                      {!passport.is_public && <span className="tool-badge">{t('passports.private')}</span>}
                    </div>
                    {passport.last_fed && <span className="tool-badge passport-animal-fed" data-tone="moss">{lastFedLabel(t, passport.last_fed)}</span>}
                    {dueBadges(t, passport, today).map((badge) => <span key={badge} className="tool-badge passport-animal-fed" data-tone="amber">{badge}</span>)}
                  </div>
                </li>
              ))}
            </ul>

            <PairingCheck passports={passports} />

            {/* After the list, and stuck to the bottom: opening its fields then never moves the cards being ticked. */}
            <form className={`tool-form passport-batch${picking ? ' is-open' : ''}`} data-tone="teal" onSubmit={submitLog} noValidate>
              <div className="passport-batch-head">
                <h2>{t('passports.logTitle', { count: selected.size })}</h2>
                <p>{t('passports.logHint')}</p>
              </div>
              {picking && <EntryFields values={entry} onChange={setEntry} allowWeight={false} />}
              {logError && <p className="tool-error" role="alert">{logError}</p>}
              {logged > 0 && <p className="tool-success" role="status">{t('passports.logSaved', { count: logged })}</p>}
              <div className="tool-actions">
                <button type="submit" disabled={saving}>{saving ? t('passports.saving') : t('passports.addEntry')}</button>
              </div>
            </form>
          </>
        )}
      </div>
    </div>
  );
}
