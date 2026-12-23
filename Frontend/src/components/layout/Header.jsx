import './Header.css';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from '../ui/LanguageSwitcher';
import AccountMenu from './AccountMenu';
import { isLoggedIn, logout } from '../../api/authApi';
import { getSpeciesLabel } from '../../constants/species';
import { Link, useLocation } from 'react-router';
import useFeature from '../../hooks/useFeature';
import useDebouncedValue from '../../hooks/useDebouncedValue';
import { getSearchSuggestions } from '../../api/listingsApi';

// The narrowest search bar worth putting beside the logo and links; below this it gets its own row.
const MIN_ONE_ROW_SEARCH_WIDTH = 360;

// Offered while the suggestion service can't be reached (and in tests without a server).
const SEARCH_OPTIONS = [
  { type: 'species', value: 'Ball Pythons' },
  { type: 'species', value: 'Crested Geckos' },
  { type: 'species', value: 'Leopard Geckos' },
  { type: 'morph', value: 'Pastel' },
  { type: 'morph', value: 'Pied' },
  { type: 'morph', value: 'Lilly White' },
  { type: 'morph', value: 'Enchi' },
  { type: 'morph', value: 'Clown' },
  { type: 'morph', value: 'Tremper Albino' },
  { type: 'morph', value: 'Tangerine' },
];

function Header({ searchTerm = '', setSearchTerm, selectedSearchTags = [], setSelectedSearchTags = () => {}, onSearch = null }) {
  const { t } = useTranslation();
  const auctionsOn = useFeature('auctions');
  const location = useLocation();
  const [draftTerm, setDraftTerm] = useState(searchTerm);
  const [draftTags, setDraftTags] = useState(selectedSearchTags);
  // On narrow screens the links live in a drop-down menu (see Header.css); wide screens ignore this.
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const menuButtonRef = useRef(null);
  const headerRef = useRef(null);
  const brandRef = useRef(null);
  const [oneRow, setOneRow] = useState(false);

  useEffect(() => {
    if (!menuOpen) return undefined;
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      setMenuOpen(false);
      menuButtonRef.current?.focus();
    };
    const closeOnOutsideClick = (event) => {
      if (!menuRef.current?.contains(event.target) && !menuButtonRef.current?.contains(event.target)) setMenuOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape);
    document.addEventListener('pointerdown', closeOnOutsideClick);
    return () => {
      document.removeEventListener('keydown', closeOnEscape);
      document.removeEventListener('pointerdown', closeOnOutsideClick);
    };
  }, [menuOpen]);
  // One row when the logo, the links and a usable search bar fit side by side (see Header.css). The
  // logo's and the links' boxes are as wide as their content in every wide layout, so switching
  // layouts doesn't change what is measured here.
  useEffect(() => {
    const header = headerRef.current;
    if (!header || typeof ResizeObserver === 'undefined') return undefined;
    const update = () => {
      const nav = menuRef.current;
      const navWidth = nav?.getBoundingClientRect().width ?? 0;
      if (!navWidth) {
        setOneRow(false); // links are in the drop-down menu
        return;
      }
      const style = getComputedStyle(header);
      const available = header.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight);
      const brandWidth = brandRef.current.getBoundingClientRect().width;
      const gap = parseFloat(style.columnGap) || 0;
      setOneRow(brandWidth + navWidth + MIN_ONE_ROW_SEARCH_WIDTH + 2 * gap <= available);
    };
    const observer = new ResizeObserver(update);
    [header, brandRef.current, menuRef.current].forEach((element) => element && observer.observe(element));
    update();
    return () => observer.disconnect();
  }, []);
  // Species tags keep the backend name as their value but are shown (and matched) in the UI language.
  const tagLabel = (tag) => (tag.type === 'species' ? getSpeciesLabel(t, tag.value) : tag.value);
  const query = draftTerm.trim().toLowerCase();
  // Species and genes from the server (any name they go by, close spellings too), debounced so
  // typing doesn't send a request per key. null: not loaded, use the built-in list.
  const debouncedQuery = useDebouncedValue(query, 200);
  const [serverOptions, setServerOptions] = useState(null);
  useEffect(() => {
    if (!debouncedQuery) {
      setServerOptions(null);
      return undefined;
    }
    let cancelled = false;
    getSearchSuggestions(debouncedQuery)
      .then((result) => {
        if (cancelled) return;
        setServerOptions([
          ...result.species.map((item) => ({ type: 'species', value: item.name })),
          ...result.genes.map((item) => ({ type: 'morph', value: item.name })),
        ]);
      })
      .catch(() => !cancelled && setServerOptions(null));
    return () => { cancelled = true; };
  }, [debouncedQuery]);
  const localOptions = SEARCH_OPTIONS.filter((option) => (
    [option.value, tagLabel(option)].some((text) => text.toLowerCase().includes(query))
  ));
  const suggestions = query ? (serverOptions && debouncedQuery === query && serverOptions.length ? serverOptions : localOptions)
    .filter((option) => !draftTags.some((tag) => tag.value === option.value)) : [];
  const commitSearch = () => {
    if (onSearch) onSearch(draftTerm, draftTags);
    else {
      setSearchTerm?.(draftTerm);
      setSelectedSearchTags(draftTags);
    }
  };
  // Off the marketplace a search takes you there (see handleHeaderSearch in App.jsx), so the button
  // says where it goes rather than just "Search".
  const submitLabel = location.pathname === '/marketplace' ? t('search.submit') : t('headerSearch.goToMarketplace');
  const currentPath = `${location.pathname}${location.search}`;
  const signInHref = location.pathname === '/signin' ? currentPath : `/signin?next=${encodeURIComponent(currentPath)}`;
  // Signing out reloads the app rather than navigating, so nothing from the old session lingers.
  const handleSignOut = async () => {
    await logout();
    window.location.href = '/marketplace';
  };
  const selectSuggestion = (option) => {
    setDraftTags([...draftTags, option]);
    setDraftTerm('');
  };

  return (
    <header ref={headerRef} className={`header${oneRow ? ' header--oneRow' : ''}`}>
      <div ref={brandRef} className="leftSection">
        <Link to="/" className="logo">
          <img src="/logo.svg" alt="Reptilian" width="153" height="44" />
        </Link>
        <LanguageSwitcher />
      </div>

      <button
        ref={menuButtonRef}
        type="button"
        className="headerMenuToggle"
        aria-expanded={menuOpen}
        aria-controls="header-menu"
        aria-label={menuOpen ? t('navigation.closeMenu') : t('navigation.menu')}
        onClick={() => setMenuOpen((open) => !open)}
      >
        <span aria-hidden="true">{menuOpen ? '✕' : '☰'}</span>
        <span className="headerMenuToggleLabel">{t('navigation.menu')}</span>
      </button>

      <div className="middleSection">
        <form className="searchForm" onSubmit={(event) => { event.preventDefault(); commitSearch(); }}>
          <div className="searchInputWrapper">
            <div className="searchTags">
              {draftTags.map((tag) => (
                <span key={`${tag.type}-${tag.value}`} className="searchTag">
                  {tagLabel(tag)}
                  <button type="button" onClick={() => setDraftTags(draftTags.filter((item) => item.value !== tag.value))} aria-label={t('search.removeTag', { value: tagLabel(tag) })}>x</button>
                </span>
              ))}
              <input type="text" placeholder={t('search.placeholder')} className="searchBar" value={draftTerm} onChange={(event) => setDraftTerm(event.target.value)} autoComplete="off" />
              <button type="submit" className="searchButton">{submitLabel}</button>
            </div>
            {suggestions.length > 0 && (
              <div className="searchSuggestions" role="listbox" aria-label={t('search.suggestions')}>
                {suggestions.map((option) => (
                  <button key={`${option.type}-${option.value}`} type="button" role="option" onClick={() => selectSuggestion(option)}>
                    <span>{tagLabel(option)}</span><small>{t(`search.types.${option.type}`)}</small>
                  </button>
                ))}
              </div>
            )}
          </div>
        </form>
      </div>

      <nav id="header-menu" ref={menuRef} className={`rightSection${menuOpen ? ' is-open' : ''}`}
        // Links navigate without a page load, so the open menu has to be closed by hand.
        onClick={(event) => event.target.closest('a') && setMenuOpen(false)}
      >
        {auctionsOn && <Link to="/auctions" className="headerLink">{t('navigation.auctions')}</Link>}
        <Link to="/rehoming" className="headerLink">{t('rehoming.navLink')}</Link>
        <button type="button" className="headerLink">{t('navigation.community')}</button>
        {isLoggedIn() ? (
          <>
            <Link to="/sell" className="headerLink headerPostLink">{t('navigation.postListing')}</Link>
            <AccountMenu onSignOut={handleSignOut} />
          </>
        ) : (
          <>
            <Link to="/sell" className="headerLink headerPostLink">{t('navigation.postListing')}</Link>
            <Link to={signInHref} className="headerButton">{t('navigation.signIn')}</Link>
          </>
        )}
      </nav>
    </header>
  );
}

export default Header;