import './SavedSearchesPage.css';
import { speciesTone } from '../components/art/speciesArt';
import EmptyState from '../components/ui/EmptyState';
import PageHero from '../components/ui/PageHero';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { deleteSavedSearch, getSavedSearches, isLoggedIn, updateSavedSearch } from '../api/listingsApi';
import { formatDateTime } from '../utils/auctionFormat';
import { errorText, toErrorState } from '../utils/errorState';
import { Link } from 'react-router';
import BookmarkIcon from '../components/ui/BookmarkIcon';

// How many filters a saved query has besides the search text (e.g. "sex=1.0&price_max=9000" → 2).
function filterCount(query) {
  return [...new URLSearchParams(query).keys()].filter((key) => key !== 'search').length;
}

// The searches the user saved from the marketplace. Each one is emailed about when new listings match
// it (the backend's send_search_alerts job); here they can rename, edit or delete them. Editing the
// filters happens on the marketplace itself (/marketplace?saved=<id>), where they can see the results.
export default function SavedSearchesPage() {
  const { t, i18n } = useTranslation();
  const [searches, setSearches] = useState(null);
  const [error, setError] = useState(null);
  const [deletingId, setDeletingId] = useState(null);
  // The search being renamed: { id, name, saving }.
  const [renaming, setRenaming] = useState(null);

  useEffect(() => {
    if (!isLoggedIn()) return;
    getSavedSearches().then(setSearches).catch((loadError) => setError(toErrorState(loadError, 'savedSearches.loadError')));
  }, []);

  if (!isLoggedIn()) {
    return (
      <div className="saved-searches-page">
        <div className="saved-searches-inner">
          <PageHero title={t('savedSearches.signedOutTitle')} scene="wanted" tone="teal" actions={<Link to="/signin?next=/saved-searches">{t('auth.signIn')}</Link>} />
        </div>
      </div>
    );
  }

  const remove = async (search) => {
    setDeletingId(search.id);
    setError(null);
    try {
      await deleteSavedSearch(search.id);
      setSearches((current) => current.filter((item) => item.id !== search.id));
    } catch (deleteError) {
      setError(toErrorState(deleteError, 'savedSearches.deleteError'));
    } finally {
      setDeletingId(null);
    }
  };

  const rename = async (event) => {
    event.preventDefault();
    setRenaming((current) => ({ ...current, saving: true }));
    setError(null);
    try {
      const updated = await updateSavedSearch(renaming.id, { name: renaming.name.trim() });
      setSearches((current) => current.map((item) => (item.id === updated.id ? { ...item, name: updated.name } : item)));
      setRenaming(null);
    } catch (renameError) {
      setError(toErrorState(renameError, 'savedSearches.renameError'));
      setRenaming((current) => ({ ...current, saving: false }));
    }
  };

  return (
    <div className="saved-searches-page">
      <div className="saved-searches-inner">
        <PageHero
          title={t('savedSearches.title')}
          lead={t('savedSearches.subtitle')}
          scene="wanted"
          tone="teal"
          actions={searches?.length > 0 && <Link to="/marketplace">{t('navigation.browseMarketplace')}</Link>}
        />
        {error && <p role="alert" className="saved-searches-error">{errorText(t, error)}</p>}
        {searches === null && !error && <p className="saved-searches-status" role="status">{t('savedSearches.loading')}</p>}
        {searches && searches.length === 0 && (
          <EmptyState
            scene="wanted"
            color="teal"
            title={t('savedSearches.empty')}
            actions={<Link className="empty-state-primary" to="/marketplace">{t('navigation.browseMarketplace')}</Link>}
          />
        )}
        {searches && searches.length > 0 && (
          <ul className="saved-searches-list">
            {searches.map((search) => {
              const filters = filterCount(search.query);
              return (
                <li key={search.id}>
                  <span className="saved-searches-mark" data-tone={speciesTone(search.name)} aria-hidden="true">
                    <BookmarkIcon />
                  </span>
                  <div className="saved-searches-details">
                    {renaming?.id === search.id ? (
                      <form className="saved-searches-rename" onSubmit={rename}>
                        <input
                          aria-label={t('savedSearches.nameLabel')}
                          value={renaming.name}
                          maxLength={100}
                          autoFocus
                          onChange={(event) => setRenaming({ ...renaming, name: event.target.value })}
                          onKeyDown={(event) => event.key === 'Escape' && setRenaming(null)}
                        />
                        <button type="submit" disabled={renaming.saving}>
                          {renaming.saving ? t('auctions.pleaseWait') : t('savedSearches.saveName')}
                        </button>
                        <button type="button" onClick={() => setRenaming(null)}>{t('savedSearches.cancel')}</button>
                      </form>
                    ) : (
                      <h2>{search.name}</h2>
                    )}
                    <p>
                      <span className="saved-searches-count">{t(`filters.categories.${search.category}`)}</span>
                      <span className="saved-searches-count">{filters > 0 ? t('savedSearches.filters', { count: filters }) : t('savedSearches.noFilters')}</span>
                      <span>{t('savedSearches.since', { date: formatDateTime(search.createdAt, i18n.resolvedLanguage) })}</span>
                    </p>
                  </div>
                  <div className="saved-searches-actions">
                    <Link to={`/marketplace?saved=${search.id}`}>{t('savedSearches.editFilters')}</Link>
                    {renaming?.id !== search.id && (
                      <button type="button" onClick={() => setRenaming({ id: search.id, name: search.name, saving: false })}>
                        {t('savedSearches.rename')}
                      </button>
                    )}
                    <button type="button" className="saved-searches-delete" disabled={deletingId === search.id} onClick={() => remove(search)}>
                      {deletingId === search.id ? t('auctions.pleaseWait') : t('savedSearches.delete')}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
