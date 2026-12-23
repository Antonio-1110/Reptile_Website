import '../Tools/ToolPage.css';
import './Passports.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useNavigate } from 'react-router';
import { isLoggedIn } from '../../api/authApi';
import {
  addEntry, cancelTransfer, claimUrl, deleteEntry, deletePassport, getPassport, passportUrl, startTransfer, todayIso,
} from '../../api/passportsApi';
import BackLink from '../../components/ui/BackLink';
import { getSpeciesLabel } from '../../constants/species';
import usePageMeta from '../../hooks/usePageMeta';
import { formatDate, formatDateTime } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';
import EntryFields from './EntryFields';
import QrCode from './QrCode';
import { ageLabel, displayName, emptyEntry, entryPayload, sexLabel, sexNotation } from './passportFormat';

function isoToDate(iso) {
  const [year, month, day] = iso.split('-').map(Number);
  return new Date(year, month - 1, day);
}

function ParentCard({ label, info, note }) {
  const { t } = useTranslation();
  return (
    <div className="passport-parent">
      <span className="passport-label">{label}</span>
      {info ? (
        <Link to={`/passports/${info.code}`}>
          {info.name || info.code} · {sexNotation(info.sex)}{info.genetics ? ` · ${info.genetics}` : ''}
        </Link>
      ) : <span>{note || t('passports.unknownParent')}</span>}
    </div>
  );
}

function EntryLine({ entry, language, onDelete }) {
  const { t } = useTranslation();
  const detail = [entry.food, entry.weight_grams != null ? `${Number(entry.weight_grams)} g` : '', entry.note].filter(Boolean).join(' · ');
  return (
    <li className={`passport-entry passport-entry-${entry.kind}`}>
      <time dateTime={entry.date}>{formatDate(isoToDate(entry.date), language)}</time>
      <span className="passport-entry-kind">{t(`passports.kinds.${entry.kind}`)}</span>
      <span className="passport-entry-detail">{detail}</span>
      <span className="passport-entry-by">
        {entry.recorded_by_role === 'breeder' && <span className="tool-badge">{t('passports.byBreeder')}</span>}
        {entry.recorded_by_role === 'previous_keeper' && <span className="tool-badge">{t('passports.byPreviousKeeper')}</span>}
        {entry.can_delete && <button type="button" className="passport-link-button" onClick={() => onDelete(entry)}>{t('passports.deleteEntry')}</button>}
      </span>
    </li>
  );
}

function HandOver({ passport, onChange }) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const transfer = passport.open_transfer;

  const run = async (action) => {
    setBusy(true);
    setError('');
    try {
      const result = await action(passport.code);
      onChange({ ...passport, open_transfer: result || null });
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(claimUrl(transfer.token));
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section className="tool-card passport-no-print" aria-labelledby="passport-hand-over">
      <h2 id="passport-hand-over">{t('passports.handOverTitle')}</h2>
      <p>{t('passports.handOverHint')}</p>
      {transfer ? (
        <div className="passport-hand-over">
          <QrCode text={claimUrl(transfer.token)} label={t('passports.handOverQrAlt')} size={140} />
          <div className="passport-hand-over-body">
            <input readOnly value={claimUrl(transfer.token)} aria-label={t('passports.handOverTitle')} onFocus={(event) => event.target.select()} />
            <p className="tool-meta">{t('passports.handOverExpires', { date: formatDateTime(new Date(transfer.expires_at), i18n.resolvedLanguage) })}</p>
            <div className="tool-actions">
              <button type="button" onClick={copy}>{copied ? t('passports.copied') : t('passports.copyLink')}</button>
              <button type="button" disabled={busy} onClick={() => run(async (code) => { await cancelTransfer(code); return null; })}>{t('passports.handOverCancel')}</button>
            </div>
          </div>
        </div>
      ) : (
        <div className="tool-actions">
          <button type="button" className="tool-primary" disabled={busy} onClick={() => run(startTransfer)}>{t('passports.handOverStart')}</button>
        </div>
      )}
      <p className="tool-meta">{t('passports.handOverAuto')}</p>
      {error && <p className="tool-error" role="alert">{error}</p>}
    </section>
  );
}

export default function PassportPage({ code }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const navigate = useNavigate();
  const [passport, setPassport] = useState(null);
  const [error, setError] = useState(null);
  const [entry, setEntry] = useState(() => emptyEntry(todayIso()));
  const [saving, setSaving] = useState(false);
  const [entryError, setEntryError] = useState('');
  const [actionError, setActionError] = useState('');
  usePageMeta(passport ? `${displayName(t, passport)} · ${t('passports.pageTitle')}` : null);

  useEffect(() => {
    let active = true;
    getPassport(code)
      .then((loaded) => active && setPassport(loaded))
      .catch((caught) => active && setError(caught.status === 404 ? 'notFound' : toErrorState(caught, 'passports.loadError')));
    return () => { active = false; };
  }, [code]);

  const backLink = isLoggedIn() && <BackLink to="/passports">{t('passports.back')}</BackLink>;

  if (error) {
    return (
      <div className="tool-page"><div className="tool-page-inner">
        {backLink}
        <p className="tool-error" role="alert">{error === 'notFound' ? t('passports.notFound') : errorText(t, error)}</p>
      </div></div>
    );
  }
  if (!passport) return <div className="tool-page"><div className="tool-page-inner"><p role="status">{t('passports.loading')}</p></div></div>;

  const reload = () => getPassport(passport.code).then(setPassport).catch(() => {});

  const submitEntry = async (event) => {
    event.preventDefault();
    setSaving(true);
    setEntryError('');
    try {
      await addEntry(passport.code, entryPayload(entry));
      setEntry(emptyEntry(todayIso(), entry));
      await reload();
    } catch (caught) {
      setEntryError(caught.message);
    } finally {
      setSaving(false);
    }
  };

  const removeEntry = async (line) => {
    if (!window.confirm(t('passports.confirmDeleteEntry'))) return;
    try {
      await deleteEntry(passport.code, line.id);
      await reload();
    } catch (caught) {
      setActionError(caught.message);
    }
  };

  const remove = async () => {
    if (!window.confirm(t('passports.confirmDelete'))) return;
    try {
      await deletePassport(passport.code);
      navigate('/passports');
    } catch (caught) {
      setActionError(caught.message);
    }
  };

  const name = displayName(t, passport);
  const facts = [
    passport.species_name && [t('passports.species'), getSpeciesLabel(t, passport.species_name)],
    [t('passports.sex'), sexLabel(t, passport.sex)],
    passport.genetics && [t('passports.genes'), passport.genetics],
    passport.hatch_date && [t('passports.hatched'), `${formatDate(isoToDate(passport.hatch_date), language)} · ${ageLabel(t, passport.hatch_date)}`],
    !passport.bred_by && passport.origin_note && [t('passports.origin'), passport.origin_note],
  ].filter(Boolean);

  return (
    <div className="tool-page passport-page">
      <div className="tool-page-inner">
        <div className="passport-no-print">{backLink}</div>

        <article className="tool-card passport-card">
          <div className="passport-head">
            {passport.photo && <img src={passport.photo} alt={name} className="passport-photo" />}
            <div className="passport-head-text">
              <p className="passport-kicker">{t('passports.pageTitle')}</p>
              <h1>{name}</h1>
              <p className="tool-meta">
                <span>{t('passports.code', { code: passport.code })}</span>
                <span>{t('passports.keepers', { count: passport.keepers })}</span>
                {!passport.is_public && <span className="tool-badge">{t('passports.private')}</span>}
              </p>
              {passport.bred_by && (
                <p className="passport-bred-by">
                  {t('passports.bredBy')} <Link to={`/sellers/${passport.bred_by.id}`}>@{passport.bred_by.username}</Link>
                </p>
              )}
            </div>
            <QrCode text={passportUrl(passport.code)} label={t('passports.qrAlt', { code: passport.code })} size={112} />
          </div>

          <dl className="passport-facts">
            {facts.map(([label, value]) => (
              <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
            ))}
          </dl>

          <section aria-labelledby="passport-parents">
            <h2 id="passport-parents">{t('passports.parents')}</h2>
            <div className="passport-parents">
              <ParentCard label={t('passports.sire')} info={passport.sire_info} note={passport.sire_note} />
              <ParentCard label={t('passports.dam')} info={passport.dam_info} note={passport.dam_note} />
            </div>
          </section>

          {passport.care_notes && (
            <section aria-labelledby="passport-care">
              <h2 id="passport-care">{t('passports.careNotes')}</h2>
              <p className="passport-pre">{passport.care_notes}</p>
            </section>
          )}

          {passport.listing_info && (
            <p className="passport-no-print">
              <span className="tool-badge">{passport.listing_info.status === 'sold' ? t('passports.listingSold') : t('passports.listing')}</span>{' '}
              <Link to={passport.listing_info.path}>{passport.listing_info.title}</Link>
            </p>
          )}
        </article>

        {passport.is_mine && !passport.is_public && <p className="tool-meta">{t('passports.privateNote')}</p>}

        <section className="tool-card" aria-labelledby="passport-log">
          <h2 id="passport-log">{t('passports.log')}</h2>
          {passport.is_mine && (
            <form className="tool-form passport-no-print" onSubmit={submitEntry} noValidate>
              <EntryFields values={entry} onChange={setEntry} />
              {entryError && <p className="tool-error" role="alert">{entryError}</p>}
              <div className="tool-actions">
                <button type="submit" disabled={saving}>{saving ? t('passports.saving') : t('passports.addEntry')}</button>
              </div>
            </form>
          )}
          {passport.entries.length === 0 ? <p className="tool-page-lead">{t('passports.logEmpty')}</p> : (
            <ul className="passport-entries">
              {passport.entries.map((line) => <EntryLine key={line.id} entry={line} language={language} onDelete={removeEntry} />)}
            </ul>
          )}
          {passport.entry_count > passport.entries.length && (
            <p className="tool-meta">{t('passports.logShowing', { shown: passport.entries.length, total: passport.entry_count })}</p>
          )}
        </section>

        {passport.offspring.length > 0 && (
          <section className="tool-card passport-no-print" aria-labelledby="passport-offspring">
            <h2 id="passport-offspring">{t('passports.offspring')}</h2>
            <ul className="passport-offspring">
              {passport.offspring.map((child) => (
                <li key={child.code}>
                  <Link to={`/passports/${child.code}`}>{child.name || child.code}</Link>
                  <span className="tool-meta"> {sexNotation(child.sex)}{child.genetics ? ` · ${child.genetics}` : ''}</span>
                </li>
              ))}
            </ul>
          </section>
        )}

        {passport.is_mine && (
          <>
            <section className="tool-card passport-no-print" aria-labelledby="passport-qr">
              <h2 id="passport-qr">{t('passports.qrTitle')}</h2>
              <p>{t('passports.qrHint')}</p>
              <div className="tool-actions">
                <button type="button" onClick={() => window.print()}>{t('passports.print')}</button>
              </div>
            </section>
            <HandOver passport={passport} onChange={setPassport} />
            <div className="tool-actions passport-no-print">
              <Link to={`/passports/${passport.code}/edit`}>{t('passports.edit')}</Link>
              <button type="button" onClick={remove}>{t('passports.delete')}</button>
            </div>
            {actionError && <p className="tool-error" role="alert">{actionError}</p>}
          </>
        )}
      </div>
    </div>
  );
}
