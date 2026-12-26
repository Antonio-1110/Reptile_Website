import './Header.css';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import LanguageSwitcher from '../ui/LanguageSwitcher';
import AccountMenu from './AccountMenu';
import CommunityMenu from './CommunityMenu';
import { CloseIcon, MenuIcon } from '../ui/Icons';
import { isLoggedIn, logout } from '../../api/authApi';
import { getSpeciesLabel } from '../../constants/species';
import { Link, useLocation } from 'react-router';
import useFeature from '../../hooks/useFeature';
import useDebouncedValue from '../../hooks/useDebouncedValue';
import useGeneNames, { rememberGeneName } from '../../hooks/useGeneNames';
import { getSearchSuggestions, getSpecies } from '../../api/listingsApi';

// The narrowest search bar worth putting beside the logo and links; below this it gets its own row.
const MIN_ONE_ROW_SEARCH_WIDTH = 360;

// How many species the empty search box suggests (the ones with the most listings).
const POPULAR_SPECIES = 8;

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
  const geneText = useGeneNames();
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
  // The suggestion list: open while the search box has focus; `active` is the option the arrow keys
  // highlighted (-1: none). Focus stays in the input throughout.
  const [suggestionsOpen, setSuggestionsOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inputRef = useRef(null);
  // Species with the most listings, offered before anything is typed (loaded on first focus).
  const [popularSpecies, setPopularSpecies] = useState(null);
  const popularRequested = useRef(false);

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
  // Tags keep the backend name as their value but are shown (and matched) in the UI language:
  // species by their label, morphs by the Chinese name keepers use (粉彩 for Pastel).
  const tagLabel = (tag) => (tag.type === 'species' ? getSpeciesLabel(t, tag.value) : geneText(tag.value));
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
        result.genes.forEach((item) => rememberGeneName(item.name, item.name_zh));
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
  const isChosen = (option) => draftTags.some((tag) => tag.type === option.type && tag.value === option.value);
  const suggestions = (query
    ? (serverOptions && debouncedQuery === query && serverOptions.length ? serverOptions : localOptions)
    : (popularSpecies || [])
  ).filter((option) => !isChosen(option));
  const suggestionsVisible = suggestionsOpen && suggestions.length > 0;
  const activeId = suggestionsVisible && active >= 0 && active < suggestions.length ? `header-search-option-${active}` : undefined;
  useEffect(() => {
    if (activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: 'nearest' });
  }, [activeId]);
  const openSuggestions = () => {
    setSuggestionsOpen(true);
    if (popularRequested.current) return;
    popularRequested.current = true;
    getSpecies()
      .then((list) => setPopularSpecies([...list]
        .sort((a, b) => (b.listing_count || 0) - (a.listing_count || 0))
        .slice(0, POPULAR_SPECIES)
        .map((species) => ({ type: 'species', value: species.name }))))
      .catch(() => setPopularSpecies(SEARCH_OPTIONS.filter((option) => option.type === 'species')));
  };
  const closeSuggestions = () => {
    setSuggestionsOpen(false);
    setActive(-1);
  };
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
    setActive(-1);
  };
  const removeTag = (tag) => {
    setDraftTags(draftTags.filter((item) => !(item.type === tag.type && item.value === tag.value)));
    inputRef.current?.focus();
  };
  const handleSearchKeyDown = (event) => {
    const count = suggestions.length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (!count) return;
      event.preventDefault(); // keep the caret where it is
      const step = event.key === 'ArrowDown' ? 1 : -1;
      setSuggestionsOpen(true);
      // Wraps around at either end; the first press starts from the top (Down) or bottom (Up).
      setActive((current) => (!suggestionsVisible || current < 0 ? (step > 0 ? 0 : count - 1) : (current + step + count) % count));
    } else if (event.key === 'Enter' && activeId) {
      event.preventDefault(); // pick the highlighted tag instead of searching
      selectSuggestion(suggestions[active]);
    } else if (event.key === 'Escape' && suggestionsVisible) {
      event.preventDefault();
      closeSuggestions();
    } else if (event.key === 'Backspace' && !draftTerm && draftTags.length) {
      setDraftTags(draftTags.slice(0, -1));
    }
  };

  return (
    <header ref={headerRef} className={`header${oneRow ? ' header--oneRow' : ''}`}>
      <div ref={brandRef} className="leftSection">
        <Link to="/" className="logo">
          {/* <use> rather than <img>, so the drawing takes its greens from the site look (--logo-mark).
              ?v= because browsers may still hold the older file, which has no #logo to point at. */}
          <svg role="img" aria-label="Reptilian" viewBox="263 234 10116 2915" width="153" height="44">
            <use href="/logo.svg?v=2#logo" />
          </svg>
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
        {menuOpen ? <CloseIcon /> : <MenuIcon />}
        <span className="headerMenuToggleLabel">{t('navigation.menu')}</span>
      </button>

      <div className="middleSection">
        <form className="searchForm" onSubmit={(event) => { event.preventDefault(); closeSuggestions(); commitSearch(); }}>
          <div className="searchInputWrapper">
            {/* Clicking the bar's empty space puts the caret in the input, as in any tag field. */}
            <div className="searchTags" onClick={(event) => event.target === event.currentTarget && inputRef.current?.focus()}>
              <div className="searchTagsField" onClick={(event) => event.target === event.currentTarget && inputRef.current?.focus()}>
                {draftTags.map((tag) => (
                  <span key={`${tag.type}-${tag.value}`} className={`searchTag searchTag--${tag.type}`}>
                    <span className="searchTagLabel">{tagLabel(tag)}</span>
                    <button type="button" onClick={() => removeTag(tag)} aria-label={t('search.removeTag', { value: tagLabel(tag) })}>×</button>
                  </span>
                ))}
                <input
                  ref={inputRef}
                  type="text"
                  placeholder={draftTags.length ? t('searchTags.addMore') : t('search.placeholder')}
                  className="searchBar"
                  value={draftTerm}
                  onChange={(event) => { setDraftTerm(event.target.value); setSuggestionsOpen(true); setActive(-1); }}
                  onFocus={openSuggestions}
                  onBlur={closeSuggestions}
                  onKeyDown={handleSearchKeyDown}
                  autoComplete="off"
                  role="combobox"
                  aria-autocomplete="list"
                  aria-expanded={suggestionsVisible}
                  aria-controls="header-search-suggestions"
                  aria-activedescendant={activeId}
                />
              </div>
              <button type="submit" className="searchButton">{submitLabel}</button>
            </div>
            {suggestionsVisible && (
              // preventDefault keeps focus in the input, so picking a tag doesn't close the list first.
              <div id="header-search-suggestions" className="searchSuggestions" role="listbox" aria-label={query ? t('search.suggestions') : t('searchTags.popular')} onMouseDown={(event) => event.preventDefault()}>
                {!query && <p className="searchSuggestionsHeading" aria-hidden="true">{t('searchTags.popular')}</p>}
                {suggestions.map((option, index) => (
                  // tabIndex -1: the arrow keys move through the options, so Tab goes on to the button.
                  <button
                    key={`${option.type}-${option.value}`}
                    id={`header-search-option-${index}`}
                    type="button"
                    role="option"
                    tabIndex={-1}
                    aria-selected={index === active}
                    className={index === active ? 'is-active' : undefined}
                    onClick={() => selectSuggestion(option)}
                  >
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
        <CommunityMenu />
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