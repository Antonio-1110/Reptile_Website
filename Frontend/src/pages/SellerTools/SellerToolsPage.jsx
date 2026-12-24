import '../Tools/ToolPage.css';
import './SellerToolsPage.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import {
  createSavedReply, deleteSavedReply, downloadSalesRecord, getAwayMode, getSalesRecord, getSavedReplies,
  setAwayMode, updateSavedReply,
} from '../../api/sellerToolsApi';
import { listingPagePath } from '../../api/listingsApi';
import usePageMeta from '../../hooks/usePageMeta';
import { formatMoney } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';
import PageHero from '../../components/ui/PageHero';
import ReptileArt from '../../components/art/ReptileArt';

function todayIso() {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

// Each tool's heading: its own colour and animal, so the three areas are told apart at a glance.
function PanelHead({ id, tone, art, title, lead }) {
  return (
    <div className="seller-panel-head" data-tone={tone}>
      <ReptileArt kind={art} />
      <div>
        <h2 id={id}>{title}</h2>
        <p>{lead}</p>
      </div>
    </div>
  );
}

function AwayModeSection() {
  const { t, i18n } = useTranslation();
  const [state, setState] = useState(null);
  const [until, setUntil] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [saved, setSaved] = useState('');

  const load = (data) => {
    setState(data);
    setUntil(data.away_until || '');
    setMessage(data.away_message || '');
  };

  useEffect(() => {
    getAwayMode().then(load).catch((caught) => setError(toErrorState(caught, 'awayMode.loadError')));
  }, []);

  const save = async (away) => {
    setBusy(true);
    setError(null);
    setSaved('');
    try {
      const data = await setAwayMode({ away, until, message: message.trim() });
      load(data);
      setSaved(away ? 'awayMode.savedOn' : 'awayMode.savedOff');
    } catch (caught) {
      setError(toErrorState(caught, 'awayMode.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const untilLabel = state?.away_until ? new Date(`${state.away_until}T00:00:00`).toLocaleDateString(i18n.resolvedLanguage) : '';

  return (
    <section className="tool-card seller-panel seller-panel-away" aria-labelledby="away-heading">
      <PanelHead id="away-heading" tone="amber" art="gecko" title={t('awayMode.heading')} lead={t('awayMode.lead')} />
      {state === null && !error && <p role="status">{t('sellerTools.loading')}</p>}
      {state?.away && (
        <p className="seller-tools-status tool-badge" data-tone="amber" role="status">
          {untilLabel ? t('awayMode.onUntil', { date: untilLabel }) : t('awayMode.on')}
        </p>
      )}
      {state && (
        <form className="tool-form" onSubmit={(event) => { event.preventDefault(); save(true); }}>
          <div className="tool-form-row">
            <label>
              {t('awayMode.until')}
              <input type="date" value={until} min={todayIso()} onChange={(event) => setUntil(event.target.value)} />
              <span className="seller-tools-hint">{t('awayMode.untilHint')}</span>
            </label>
          </div>
          <label>
            {t('awayMode.message')}
            <input value={message} maxLength={200} onChange={(event) => setMessage(event.target.value)} placeholder={t('awayMode.messagePlaceholder')} />
            <span className="seller-tools-hint">{t('awayMode.messageHint')}</span>
          </label>
          <div className="tool-actions">
            <button type="submit" disabled={busy}>{state.away ? t('awayMode.update') : t('awayMode.turnOn')}</button>
            {state.away && <button type="button" disabled={busy} onClick={() => save(false)}>{t('awayMode.turnOff')}</button>}
          </div>
        </form>
      )}
      {error && <p className="tool-error" role="alert">{errorText(t, error)}</p>}
      {saved && <p className="tool-success" role="status">{t(saved)}</p>}
    </section>
  );
}

function SavedRepliesSection() {
  const { t } = useTranslation();
  const [replies, setReplies] = useState(null);
  const [draft, setDraft] = useState({ id: null, title: '', body: '' });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    getSavedReplies().then(setReplies).catch((caught) => setError(toErrorState(caught, 'savedReplies.loadError')));
  }, []);

  const save = async (event) => {
    event.preventDefault();
    if (!draft.title.trim() || !draft.body.trim()) {
      setError({ key: 'savedReplies.required' });
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const fields = { title: draft.title.trim(), body: draft.body.trim() };
      const reply = draft.id ? await updateSavedReply(draft.id, fields) : await createSavedReply(fields);
      setReplies((current) => (draft.id ? current.map((item) => (item.id === reply.id ? reply : item)) : [...current, reply]));
      setDraft({ id: null, title: '', body: '' });
    } catch (caught) {
      setError(toErrorState(caught, 'savedReplies.saveError'));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (reply) => {
    setError(null);
    try {
      await deleteSavedReply(reply.id);
      setReplies((current) => current.filter((item) => item.id !== reply.id));
      if (draft.id === reply.id) setDraft({ id: null, title: '', body: '' });
    } catch (caught) {
      setError(toErrorState(caught, 'savedReplies.saveError'));
    }
  };

  return (
    <section className="tool-card seller-panel seller-panel-replies" aria-labelledby="saved-replies-heading">
      <PanelHead id="saved-replies-heading" tone="teal" art="chameleon" title={t('savedReplies.heading')} lead={t('savedReplies.lead')} />
      {replies === null && !error && <p role="status">{t('sellerTools.loading')}</p>}
      <div className="seller-tools-replies">
      {replies?.length === 0 && <p className="seller-tools-none">{t('savedReplies.empty')}</p>}
      {replies?.length > 0 && (
        <ul className="tool-list">
          {replies.map((reply) => (
            <li key={reply.id} className="seller-tools-reply">
              <h3>{reply.title}</h3>
              <p className="seller-tools-reply-body">{reply.body}</p>
              <div className="tool-actions">
                <button type="button" onClick={() => setDraft({ id: reply.id, title: reply.title, body: reply.body })}>{t('savedReplies.edit')}</button>
                <button type="button" onClick={() => remove(reply)} aria-label={t('savedReplies.deleteNamed', { title: reply.title })}>{t('savedReplies.delete')}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {replies && (
        <form className="tool-form" onSubmit={save}>
          <h3>{draft.id ? t('savedReplies.editHeading') : t('savedReplies.addHeading')}</h3>
          <label>
            {t('savedReplies.titleLabel')}
            <input value={draft.title} maxLength={60} onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))} placeholder={t('savedReplies.titlePlaceholder')} />
          </label>
          <label>
            {t('savedReplies.bodyLabel')}
            <textarea rows={4} value={draft.body} maxLength={1000} onChange={(event) => setDraft((current) => ({ ...current, body: event.target.value }))} placeholder={t('savedReplies.bodyPlaceholder')} />
            <span className="seller-tools-hint">{t('savedReplies.placeholders')}</span>
          </label>
          <div className="tool-actions">
            <button type="submit" disabled={busy}>{draft.id ? t('savedReplies.saveChanges') : t('savedReplies.add')}</button>
            {draft.id && <button type="button" onClick={() => setDraft({ id: null, title: '', body: '' })}>{t('savedReplies.cancel')}</button>}
          </div>
        </form>
      )}
      </div>
      {error && <p className="tool-error" role="alert">{errorText(t, error)}</p>}
    </section>
  );
}

function SalesRecordSection() {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const [record, setRecord] = useState(null);
  const [error, setError] = useState(null);
  const [downloading, setDownloading] = useState(false);

  useEffect(() => {
    getSalesRecord().then(setRecord).catch((caught) => setError(toErrorState(caught, 'salesRecord.loadError')));
  }, []);

  const download = async () => {
    setDownloading(true);
    setError(null);
    try {
      await downloadSalesRecord();
    } catch (caught) {
      setError(toErrorState(caught, 'salesRecord.downloadError'));
    } finally {
      setDownloading(false);
    }
  };

  const money = (value) => (value == null ? '—' : formatMoney(value, 'TWD', language));

  return (
    <section className="tool-card seller-panel seller-panel-sales" aria-labelledby="sales-heading">
      <PanelHead id="sales-heading" tone="moss" art="snake" title={t('salesRecord.heading')} lead={t('salesRecord.lead')} />
      {record === null && !error && <p role="status">{t('sellerTools.loading')}</p>}
      {record && (
        <>
          <dl className="seller-tools-figures">
            {record.summary.priced_count > 0 && (
              <div>
                <dt>{t('dealsView.salesTotal')}</dt>
                <dd>{money(record.summary.sale_total)}</dd>
                <dd className="seller-tools-figure-note">{t('salesRecord.total', { total: money(record.summary.sale_total), count: record.summary.priced_count })}</dd>
              </div>
            )}
            <div>
              <dt>{t('dealsView.salesCount')}</dt>
              <dd>{record.summary.count}</dd>
            </div>
          </dl>
          {record.results.length === 0 ? (
            <p className="seller-tools-none">{t('salesRecord.empty')} <Link to="/my-listings">{t('salesRecord.myListings')}</Link></p>
          ) : (
            <div className="seller-tools-table-wrap" tabIndex={0} role="region" aria-label={t('salesRecord.heading')}>
              <table className="seller-tools-table">
                <thead>
                  <tr>
                    <th scope="col">{t('salesRecord.columns.date')}</th>
                    <th scope="col">{t('salesRecord.columns.listing')}</th>
                    <th scope="col">{t('salesRecord.columns.asking')}</th>
                    <th scope="col">{t('salesRecord.columns.sold')}</th>
                  </tr>
                </thead>
                <tbody>
                  {record.results.map((row) => (
                    <tr key={`${row.type}-${row.listing_id}-${row.animal_id || ''}`}>
                      <td data-label={t('salesRecord.columns.date')}>{new Date(row.sold_at).toLocaleDateString(language)}</td>
                      <td>
                        <Link to={listingPagePath(row.listing_id, row.type)}>{row.title}</Link>
                        {row.label && <span className="seller-tools-sub">{t('salesRecord.animal', { label: row.label })}</span>}
                        {row.genetics && <span className="seller-tools-sub">{row.genetics}</span>}
                      </td>
                      <td data-label={t('salesRecord.columns.asking')}>{money(row.asking_price)}</td>
                      <td data-label={t('salesRecord.columns.sold')}>{money(row.sale_price)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <p className="seller-tools-hint">{t('salesRecord.priceHint')}</p>
          <div className="tool-actions">
            <button type="button" onClick={download} disabled={downloading || record.results.length === 0}>
              {downloading ? t('salesRecord.downloading') : t('salesRecord.download')}
            </button>
          </div>
        </>
      )}
      {error && <p className="tool-error" role="alert">{errorText(t, error)}</p>}
    </section>
  );
}

// A seller's own tools in one place: away mode, saved replies and the sales record.
export default function SellerToolsPage() {
  const { t } = useTranslation();
  usePageMeta(t('sellerToolsPage.title'));
  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero
          title={t('sellerToolsPage.title')}
          lead={t('sellerToolsPage.lead')}
          scene="tools"
          tone="plum"
          actions={(
            <>
              <Link to="/inquiries">{t('inquiries.title')}</Link>
              <Link to="/my-listings">{t('salesRecord.myListings')}</Link>
            </>
          )}
        />
        <div className="seller-tools-grid">
          <AwayModeSection />
          <SavedRepliesSection />
          <SalesRecordSection />
        </div>
      </div>
    </div>
  );
}
