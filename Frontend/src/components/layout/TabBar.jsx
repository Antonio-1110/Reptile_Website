import './TabBar.css';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { CompassIcon, HomeIcon, MarketIcon, PersonIcon, PlusIcon } from '../ui/Icons';
import { NAV_SECTIONS } from './navLinks';

// Pages the Explore tab leads to, so it stays lit while one of them is open.
const EXPLORE_PATHS = ['/explore', ...NAV_SECTIONS.flatMap((section) => section.links.map((link) => link.to))
  .filter((to) => !to.startsWith('/marketplace'))];
const ACCOUNT_PATHS = ['/account', '/saved', '/saved-searches', '/following', '/offers', '/repeat-orders', '/orders',
  '/my-listings', '/inquiries', '/my-shop', '/seller-tools', '/passports', '/alerts', '/settings', '/signin'];
const under = (pathname, paths) => paths.some((path) => pathname === path || pathname.startsWith(`${path}/`));

// The phone and tablet navigation: five tabs fixed to the bottom of the screen, within thumb reach.
// Wider screens hide it (TabBar.css) and use the header's category row and buttons instead.
export default function TabBar({ signedIn, signInHref, waiting = 0 }) {
  const { t } = useTranslation();
  const { pathname } = useLocation();
  const tabs = [
    { key: 'home', to: '/', icon: <HomeIcon />, current: pathname === '/' },
    { key: 'market', to: '/marketplace', icon: <MarketIcon />, current: pathname === '/marketplace' || pathname.startsWith('/posts/') || pathname.startsWith('/equipment/') },
    { key: 'post', to: '/sell', icon: <PlusIcon />, current: pathname === '/sell' || pathname === '/postinput' },
    { key: 'explore', to: '/explore', icon: <CompassIcon />, current: under(pathname, EXPLORE_PATHS) },
    { key: 'account', to: signedIn ? '/account' : signInHref, icon: <PersonIcon />, current: under(pathname, ACCOUNT_PATHS) },
  ];

  return (
    <nav className="tabBar" aria-label={t('navBar.tabsLabel')}>
      {tabs.map((tab) => (
        <Link key={tab.key} to={tab.to} className={`tabBarLink tabBarLink--${tab.key}`} aria-current={tab.current ? 'page' : undefined}>
          <span className="tabBarIcon">{tab.icon}</span>
          <span className="tabBarLabel">{t(`navBar.tabs.${tab.key === 'account' && !signedIn ? 'signIn' : tab.key}`)}</span>
          {tab.key === 'account' && waiting > 0 && (
            <span className="tabBarBadge">
              <span aria-hidden="true">{waiting}</span>
              <span className="accountMenuSr">{t('navBar.waitingCount', { count: waiting })}</span>
            </span>
          )}
        </Link>
      ))}
    </nav>
  );
}
