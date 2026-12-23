import '../Tools/ToolPage.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getExpos } from '../../api/sellerToolsApi';
import { getLocationKey, getLocationLabel } from '../../constants/locations';
import { intlLocale } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';

function dateRange(start, end, language) {
  const format = new Intl.DateTimeFormat(intlLocale(language), { month: 'long', day: 'numeric', weekday: 'short', timeZone: 'UTC' });
  const from = new Date(`${start}T00:00:00Z`);
  const to = new Date(`${end}T00:00:00Z`);
  return start === end ? format.format(from) : format.formatRange(from, to);
}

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
        <h1>{t('sellerTools.expos.title')}</h1>
        <p className="tool-page-lead">{t('sellerTools.expos.lead')}</p>
        {error && (
          <div className="tool-card">
            <p className="tool-error" role="alert">{errorText(t, error)}</p>
            <div className="tool-actions"><button type="button" onClick={load}>{t('listings.retry')}</button></div>
          </div>
        )}
        {!error && expos === null && <p role="status">{t('sellerTools.loading')}</p>}
        {expos?.length === 0 && <p className="tool-page-lead">{t('sellerTools.expos.empty')}</p>}
        <ul className="tool-list">
          {expos?.map((expo) => (
            <li key={expo.id} className="tool-card">
              <h2>{language === 'zh' ? expo.name_zh : expo.name_en}</h2>
              <div className="tool-meta">
                <span>{dateRange(expo.starts_on, expo.ends_on, i18n.resolvedLanguage)}</span>
                {expo.city && <span>{getLocationLabel(t, getLocationKey(expo.city) || expo.city)}</span>}
                {expo.venue && <span>{expo.venue}</span>}
              </div>
              {expo.url && <p><a href={expo.url} target="_blank" rel="noopener noreferrer">{t('sellerTools.expos.organiser')}</a></p>}
            </li>
          ))}
        </ul>
        <p className="tool-page-lead">
          {t('sellerTools.expos.labelsHint')} <Link to="/my-listings/labels">{t('sellerTools.expos.labelsLink')}</Link>
        </p>
      </div>
    </div>
  );
}
