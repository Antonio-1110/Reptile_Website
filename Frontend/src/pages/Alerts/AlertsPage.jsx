import '../Tools/ToolPage.css';
import './AlertsPage.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getAlertsPage, markAllAlertsRead } from '../../api/alertsApi';
import { isLoggedIn } from '../../api/listingsApi';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import { ALERTS_CHANGED } from '../../components/layout/AccountMenu';
import usePageMeta from '../../hooks/usePageMeta';
import { formatDateTime } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';

// The user's site alerts, newest first. Opening the page counts as reading them: they're marked read
// once shown (so they stay out of the summary email), but keep their "New" tag until the next visit.
export default function AlertsPage() {
  const { t, i18n } = useTranslation();
  usePageMeta(t('alerts.title'));
  const language = i18n.resolvedLanguage;
  const [feed, setFeed] = useState({ alerts: null, nextPage: 1, loading: true, error: null });

  const load = useCallback((page) => {
    setFeed((current) => ({ ...current, loading: true, error: null }));
    getAlertsPage(page)
      .then(({ results, hasMore }) => {
        setFeed((current) => ({
          alerts: page === 1 ? results : [...(current.alerts || []), ...results],
          nextPage: hasMore ? page + 1 : null,
          loading: false,
          error: null,
        }));
        if (results.some((alert) => !alert.isRead)) {
          markAllAlertsRead().then(() => window.dispatchEvent(new Event(ALERTS_CHANGED))).catch(() => {});
        }
      })
      .catch((error) => setFeed((current) => ({ ...current, loading: false, error: toErrorState(error, 'alerts.loadError') })));
  }, []);

  useEffect(() => {
    if (isLoggedIn()) load(1);
  }, [load]);

  if (!isLoggedIn()) {
    return (
      <div className="tool-page">
        <div className="tool-page-inner">
          <PageHero
            title={t('alerts.signedOutTitle')}
            scene="alerts"
            tone="amber"
            actions={<Link to={`/signin?next=${encodeURIComponent('/alerts')}`}>{t('auth.signIn')}</Link>}
          />
        </div>
      </div>
    );
  }

  const { alerts } = feed;
  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero title={t('alerts.title')} lead={t('alerts.subtitle')} scene="alerts" tone="amber">
          <p className="alerts-note">{t('alerts.emailNote')}</p>
        </PageHero>

        {feed.error && (
          <EmptyState
            tone="error"
            title={errorText(t, feed.error)}
            actions={<button type="button" onClick={() => load(alerts ? feed.nextPage || 1 : 1)}>{t('listings.retry')}</button>}
          />
        )}
        {alerts === null && feed.loading && <p role="status">{t('alerts.loading')}</p>}
        {alerts && alerts.length === 0 && (
          <EmptyState
            scene="alerts"
            color="amber"
            title={t('alerts.empty')}
            actions={<Link className="empty-state-primary" to="/marketplace">{t('alerts.browse')}</Link>}
          />
        )}

        {alerts && alerts.length > 0 && (
          <ul className="alerts-list">
            {alerts.map((alert) => (
              <li key={alert.id} className={`tool-card alerts-row${alert.isRead ? '' : ' is-new'}`} data-tone="amber">
                <h2>
                  {!alert.isRead && <span className="alerts-new">{t('alerts.new')}</span>}
                  {alert.title}
                </h2>
                <p className="alerts-body">{alert.body}</p>
                <div className="alerts-row-foot">
                  <time dateTime={alert.createdAt.toISOString()}>{formatDateTime(alert.createdAt, language)}</time>
                  {alert.link && <Link className="tool-card-link alerts-open" to={alert.link}>{t('alerts.open')}</Link>}
                </div>
              </li>
            ))}
          </ul>
        )}

        {alerts && feed.nextPage && !feed.error && (
          <div className="tool-actions alerts-more">
            <button type="button" disabled={feed.loading} onClick={() => load(feed.nextPage)}>{t('alerts.loadMore')}</button>
          </div>
        )}
      </div>
    </div>
  );
}
