import '../Tools/ToolPage.css';
import './Expos.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getExpos } from '../../api/sellerToolsApi';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import { getLocationKey, getLocationLabel } from '../../constants/locations';
import { intlLocale } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';

function dateRange(start, end, language) {
  const format = new Intl.DateTimeFormat(intlLocale(language), { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'UTC' });
  const from = new Date(`${start}T00:00:00Z`);
  const to = new Date(`${end}T00:00:00Z`);
  return start === end ? format.format(from) : format.formatRange(from, to);
}

const utcDay = (date) => new Date(`${date}T00:00:00Z`);

// "today", "in 18 days": how long until the doors open, by the reader's calendar. An expo already
// running counts as today.
function countdown(start, language) {
  const now = new Date();
  const today = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
  const days = Math.max(0, Math.round((utcDay(start) - today) / 86400000));
  return new Intl.RelativeTimeFormat(intlLocale(language), { numeric: 'auto' }).format(days, 'day');
}

function datePart(date, options, language) {
  return new Intl.DateTimeFormat(intlLocale(language), { ...options, timeZone: 'UTC' }).format(utcDay(date));
}

// The big date on the ticket. It repeats the date range in words, so screen readers skip it.
function DateBlock({ date, language }) {
  return (
    <div className="expo-date" aria-hidden="true">
      <span className="expo-date-month">{datePart(date, { month: 'short' }, language)}</span>
      {/* parseInt drops the 日 that Chinese appends to a lone day. */}
      <span className="expo-date-day">{parseInt(datePart(date, { day: 'numeric' }, language), 10)}</span>
      <span>{datePart(date, { year: 'numeric' }, language)}</span>
    </div>
  );
}

const TONES = ['teal', 'amber', 'moss', 'clay', 'plum'];

// Upcoming reptile expos (staff keep the list in the admin), with a nudge to print expo labels.
export default function ExposPage() {
  const { t, i18n } = useTranslation();
  const [expos, setExpos] = useState(null);
  const [error, setError] = useState(null);
  const language = i18n.resolvedLanguage === 'zh' ? 'zh' : 'en';

  const load = () => {
    setError(null);
    getExpos().then(setExpos).catch((caught) => setError(toErrorState(caught, 'sellerTools.expos.loadError')));
  };
  useEffect(load, []);

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero title={t('sellerTools.expos.title')} lead={t('sellerTools.expos.lead')} scene="expos" tone="teal" />
        {error && (
          <EmptyState
            tone="error"
            title={errorText(t, error)}
            actions={<button type="button" onClick={load}>{t('listings.retry')}</button>}
          />
        )}
        {!error && expos === null && <p role="status">{t('sellerTools.loading')}</p>}
        {expos?.length === 0 && (
          <EmptyState
            art="turtle"
            color="teal"
            title={t('sellerTools.expos.empty')}
            actions={<Link to="/marketplace">{t('siteFooter.browse')}</Link>}
          />
        )}
        {expos?.length > 0 && (
          <ul className="tool-list expo-list">
            {expos.map((expo, index) => (
              <li key={expo.id} className="tool-card expo-ticket" data-tone={TONES[index % TONES.length]}>
                <DateBlock date={expo.starts_on} language={i18n.resolvedLanguage} />
                <div className="expo-body">
                  <span className="tool-badge" data-tone={TONES[index % TONES.length]}>{countdown(expo.starts_on, i18n.resolvedLanguage)}</span>
                  <h2><Link to={`/expos/${expo.id}`}>{language === 'zh' ? expo.name_zh : expo.name_en}</Link></h2>
                  <p className="expo-when">{dateRange(expo.starts_on, expo.ends_on, i18n.resolvedLanguage)}</p>
                  <p className="expo-where">
                    {expo.venue && <span>{expo.venue}</span>}
                    {expo.city && <span>{getLocationLabel(t, getLocationKey(expo.city) || expo.city)}</span>}
                  </p>
                  <p className="tool-actions">
                    <Link to={`/expos/${expo.id}`}>{t('expoPage.seePickups')}</Link>
                    {expo.url && <a href={expo.url} target="_blank" rel="noopener noreferrer">{t('sellerTools.expos.organiser')}</a>}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
        <aside className="expo-labels" data-tone="amber">
          <p>{t('sellerTools.expos.labelsHint')}</p>
          <Link to="/my-listings/labels">{t('sellerTools.expos.labelsLink')}</Link>
        </aside>
      </div>
    </div>
  );
}
