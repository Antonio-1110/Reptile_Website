import './AccountMenu.css';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { ChevronIcon } from '../ui/Icons';

// The pages keepers use together rather than to buy or sell one listing, behind the header's
// "Explore" button. Same disclosure pattern as the account menu: a button and a list of links.
export default function CommunityMenu() {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const buttonRef = useRef(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    const closeOutside = (event) => {
      if (!containerRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('keydown', closeOnEscape, true);
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('focusin', closeOutside);
    return () => {
      document.removeEventListener('keydown', closeOnEscape, true);
      document.removeEventListener('pointerdown', closeOutside);
      document.removeEventListener('focusin', closeOutside);
    };
  }, [open]);

  const links = [
    ['/wanted', t('sellerTools.wanted.title')],
    ['/hatches', t('hatches.title')],
    ['/rehoming', t('rehoming.title')],
    ['/expos', t('sellerTools.expos.title')],
    ['/vets', t('vets.footerLink')],
    ['/tools/pairing-calculator', t('pairing.footerLink')],
    ['/which-reptile', t('quiz.title')],
    ['/morphs', t('morphs.title')],
    ['/lost-found', t('lostFound.title')],
    ['/boarding', t('boarding.title')],
    ['/feeders', t('feeders.title')],
  ];

  return (
    <div ref={containerRef} className={`accountMenu communityMenu${open ? ' is-open' : ''}`}>
      <button
        ref={buttonRef}
        type="button"
        className="headerLink communityMenuToggle"
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((value) => !value)}
      >
        {t('navigation.community')}
        <ChevronIcon className="accountMenuCaret" />
      </button>
      <ul id={listId} className="accountMenuList communityMenuList" hidden={!open}>
        {links.map(([to, label]) => (
          <li key={to}>
            <Link to={to} className="accountMenuItem" onClick={() => setOpen(false)}>{label}</Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
