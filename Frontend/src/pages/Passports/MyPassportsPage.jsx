import '../Tools/ToolPage.css';
import './Passports.css';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getMyPassports, logForMany, todayIso } from '../../api/passportsApi';
import { getSpeciesLabel } from '../../constants/species';
import usePageMeta from '../../hooks/usePageMeta';
import { errorText, toErrorState } from '../../utils/errorState';
import EntryFields from './EntryFields';
import { displayName, emptyEntry, entryPayload, lastFedLabel, sexNotation } from './passportFormat';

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

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <h1>{t('passports.title')}</h1>
        <p className="tool-page-lead">{t('passports.intro')}</p>
        <div className="tool-actions">
          <Link className="tool-primary" to="/passports/new">{t('passports.newPassport')}</Link>
          <Link to="/passports/clutch">{t('passports.newClutch')}</Link>
        </div>

        {error && <p className="tool-error" role="alert">{errorText(t, error)}</p>}
        {!error && passports === null && <p role="status">{t('passports.loading')}</p>}
        {passports?.length === 0 && (
          <div className="tool-card">
            <h2>{t('passports.empty')}</h2>
            <p>{t('passports.emptyBody')}</p>
          </div>
        )}

        {passports?.length > 0 && (
          <>
            <form className="tool-card tool-form" onSubmit={submitLog} noValidate>
              <h2>{t('passports.logTitle', { count: selected.size })}</h2>
              <p className="tool-page-lead">{t('passports.logHint')}</p>
              <EntryFields values={entry} onChange={setEntry} allowWeight={false} />
              {logError && <p className="tool-error" role="alert">{logError}</p>}
              {logged > 0 && <p className="tool-success" role="status">{t('passports.logSaved', { count: logged })}</p>}
              <div className="tool-actions">
                <button type="submit" disabled={saving}>{saving ? t('passports.saving') : t('passports.addEntry')}</button>
              </div>
            </form>

            <div className="passport-list-tools">
              <label className="passport-search">
                <span>{t('passports.search')}</span>
                <input type="search" value={term} onChange={(event) => setTerm(event.target.value)} placeholder={t('passports.searchPlaceholder')} />
              </label>
              <span className="tool-meta">{t('passports.count', { count: shown.length })}</span>
              <button type="button" onClick={() => setSelected(new Set(shown.map((passport) => passport.code)))}>{t('passports.selectAll')}</button>
              <button type="button" onClick={() => setSelected(new Set())}>{t('passports.selectNone')}</button>
            </div>

            <ul className="tool-list passport-rows">
              {shown.map((passport) => (
                <li key={passport.code} className={`tool-card passport-row${selected.has(passport.code) ? ' is-selected' : ''}`}>
                  <input
                    type="checkbox"
                    checked={selected.has(passport.code)}
                    onChange={() => toggle(passport.code)}
                    aria-label={t('passports.select', { name: displayName(t, passport) })}
                  />
                  {passport.photo ? <img src={passport.photo} alt="" className="passport-row-photo" loading="lazy" /> : <span className="passport-row-photo" aria-hidden="true" />}
                  <div className="passport-row-body">
                    <Link to={`/passports/${passport.code}`} className="passport-row-name">{displayName(t, passport)}</Link>
                    <div className="tool-meta">
                      <span>{sexNotation(passport.sex)}</span>
                      {passport.species_name && <span>{getSpeciesLabel(t, passport.species_name)}</span>}
                      {passport.genetics && <span>{passport.genetics}</span>}
                      {!passport.is_public && <span className="tool-badge">{t('passports.private')}</span>}
                    </div>
                  </div>
                  <span className="passport-row-fed">{lastFedLabel(t, passport.last_fed)}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
