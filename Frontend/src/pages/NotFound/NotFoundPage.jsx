import { useEffect } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import EmptyState from '../../components/ui/EmptyState';
import usePageMeta from '../../hooks/usePageMeta';

// Shown for addresses the site doesn't have. Before this, a mistyped or stale link quietly opened
// the home page, so people couldn't tell the link was wrong.
export default function NotFoundPage() {
  const { t } = useTranslation();
  usePageMeta(t('notFound.pageTitle'));

  // Vercel serves every path with a 200, so tell search engines not to list this page.
  useEffect(() => {
    const meta = document.createElement('meta');
    meta.name = 'robots';
    meta.content = 'noindex';
    document.head.appendChild(meta);
    return () => meta.remove();
  }, []);

  return (
    <div className="tool-page">
      <div className="tool-page-inner tool-page-inner--narrow">
        <EmptyState
          art="turtle"
          color="amber"
          title={t('notFound.title')}
          titleAs="h1"
          actions={(
            <>
              <Link to="/marketplace">{t('notFound.marketplace')}</Link>
              <Link to="/">{t('notFound.home')}</Link>
            </>
          )}
        >
          {t('notFound.text')}
        </EmptyState>
      </div>
    </div>
  );
}
