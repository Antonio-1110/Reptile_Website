import './AccountMenu.css';
import { useEffect, useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getMe } from '../../api/authApi';
import useFeature from '../../hooks/useFeature';
import { ChevronIcon } from '../ui/Icons';

// Staff get a link to the staff page; the server refuses everyone else whatever the menu shows.
function useIsStaff() {
  const [isStaff, setIsStaff] = useState(false);
  useEffect(() => {
    let active = true;
    getMe().then((me) => active && setIsStaff(Boolean(me.is_staff))).catch(() => {});
    return () => { active = false; };
  }, []);
  return isStaff;
}

function CountBadge({ count, label }) {
  if (!count) return null;
  return (
    <span className="accountMenuBadge">
      <span aria-hidden="true">{count}</span>
      <span className="accountMenuSr">{label}</span>
    </span>
  );
}

// The signed-in user's pages, grouped by what they are doing: buying, selling, keeping their animals.
// Shared by the header's "My account" panel and the phone's My account page.
export function AccountLinkGroups({ counts, onPick, onSignOut }) {
  const { t } = useTranslation();
  const auctionsOn = useFeature('auctions');
  const isStaff = useIsStaff();
  const badges = {
    '/inquiries': [counts.inquiries, t('inquiries.waitingCount', { count: counts.inquiries })],
    '/offers': [counts.deals, t('deals.waitingCount', { count: counts.deals })],
    '/alerts': [counts.alerts, t('alerts.unreadCount', { count: counts.alerts })],
  };
  // Orders only come from auctions and buy now, so the page goes with the auctions switch.
  const groups = [
    ['buying', [
      ['/saved', t('accountMenu.savedListings')],
      ['/saved-searches', t('savedSearches.title')],
      ['/following', t('sellerTools.following.title')],
      ['/offers', t('deals.title')],
      ['/repeat-orders', t('repeatOrders.title')],
      auctionsOn && ['/orders', t('myOrders.title')],
    ]],
    ['selling', [
      ['/my-listings', t('navigation.myListings')],
      ['/inquiries', t('inquiries.title')],
      ['/my-shop', t('shop.menuItem')],
      ['/seller-tools', t('sellerToolsPage.menuItem')],
    ]],
    ['keeping', [
      ['/passports', t('passports.menu')],
      ['/alerts', t('alerts.title')],
      ['/settings', t('accountSettings.title')],
      isStaff && ['/staff', t('staff.title')],
    ]],
  ];

  return (
    <div className="accountGroups">
      {groups.map(([key, links]) => (
        <section key={key} className="accountGroup" aria-labelledby={`account-group-${key}`}>
          <h2 id={`account-group-${key}`} className="accountGroupHeading">{t(`navBar.account.${key}`)}</h2>
          <ul>
            {links.filter(Boolean).map(([to, label]) => (
              <li key={to}>
                <Link to={to} className="accountMenuItem" onClick={onPick}>
                  {label}
                  {badges[to] && <CountBadge count={badges[to][0]} label={badges[to][1]} />}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <div className="accountGroupFooter">
        <button type="button" className="accountMenuItem" onClick={onSignOut}>{t('navigation.signOut')}</button>
      </div>
    </div>
  );
}

// Everything that belongs to the signed-in user, behind one "My account" button. A disclosure (button
// + panel of links) rather than an ARIA menu: the items are ordinary links, so Tab moves through them
// and screen readers announce them as links.
export default function AccountMenu({ onSignOut, counts = { inquiries: 0, alerts: 0, deals: 0 } }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const containerRef = useRef(null);
  const buttonRef = useRef(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const closeOnEscape = (event) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    // A click elsewhere, or focus leaving the panel (Tab past the last item), closes it.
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

  // Alerts have the header's bell; this button counts what waits on the user's answer.
  const waiting = counts.inquiries + counts.deals;
  return (
    <div ref={containerRef} className={`accountMenu${open ? ' is-open' : ''}`}>
      <button
        ref={buttonRef}
        type="button"
        className="accountMenuToggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        {t('accountMenu.toggle')}
        <CountBadge
          count={waiting}
          label={[
            counts.inquiries > 0 && t('inquiries.waitingCount', { count: counts.inquiries }),
            counts.deals > 0 && t('deals.waitingCount', { count: counts.deals }),
          ].filter(Boolean).join(', ')}
        />
        <ChevronIcon className="accountMenuCaret" />
      </button>
      <div id={panelId} className="accountMenuList" hidden={!open}>
        {open && <AccountLinkGroups counts={counts} onPick={() => setOpen(false)} onSignOut={onSignOut} />}
      </div>
    </div>
  );
}
