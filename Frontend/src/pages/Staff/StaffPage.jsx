import './StaffPage.css';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, NavLink, Route, Routes } from 'react-router';
import { getMe, isLoggedIn } from '../../api/authApi';
import { getStaffSession, STAFF_SESSION_EXPIRED } from '../../api/staffApi';
import usePageMeta from '../../hooks/usePageMeta';
import StaffSignIn from './StaffSignIn';
import StaffDashboard from './sections/StaffDashboard';
import StaffReports from './sections/StaffReports';
import StaffListings from './sections/StaffListings';
import StaffAccounts from './sections/StaffAccounts';
import StaffAccountDetail from './sections/StaffAccountDetail';
import StaffSpecies from './sections/StaffSpecies';
import StaffPermits from './sections/StaffPermits';
import StaffApplications from './sections/StaffApplications';
import StaffMoney from './sections/StaffMoney';
import StaffShillFlags from './sections/StaffShillFlags';
import StaffSettings from './sections/StaffSettings';
import StaffAudit from './sections/StaffAudit';

const SECTIONS = [
  ['', 'dashboard'],
  ['reports', 'reports'],
  ['listings', 'listings'],
  ['accounts', 'accounts'],
  ['species', 'species'],
  ['permits', 'permits', 'protectedSpecies.staff.section'],
  ['applications', 'applications'],
  ['money', 'money'],
  ['shill-flags', 'shillFlags'],
  ['settings', 'settings'],
  ['audit', 'audit'],
];

// The in-site staff page (#57). Only staff accounts see it; everyone else gets the ordinary "not
// found" message, and the server refuses every staff call anyway (staff/permissions.py).
export default function StaffPage() {
  const { t } = useTranslation();
  usePageMeta(t('staff.title'));
  const [me, setMe] = useState(isLoggedIn() ? null : false);
  const [verified, setVerified] = useState(Boolean(getStaffSession()));

  useEffect(() => {
    if (!isLoggedIn()) return undefined;
    let active = true;
    getMe().then((result) => active && setMe(result)).catch(() => active && setMe(false));
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const expire = () => setVerified(false);
    window.addEventListener(STAFF_SESSION_EXPIRED, expire);
    return () => window.removeEventListener(STAFF_SESSION_EXPIRED, expire);
  }, []);

  const onVerified = useCallback(() => setVerified(true), []);

  if (me === null) return <div className="staff-page"><p role="status" className="staff-status">{t('staff.loading')}</p></div>;
  if (!me || !me.is_staff) {
    return (
      <div className="staff-page">
        <div className="staff-denied">
          <h1>{t('staff.notFound')}</h1>
          <Link to="/">{t('staff.home')}</Link>
        </div>
      </div>
    );
  }

  if (!verified) return <div className="staff-page"><StaffSignIn onVerified={onVerified} /></div>;

  return (
    <div className="staff-page">
      <div className="staff-layout">
        <nav className="staff-nav" aria-label={t('staff.navLabel')}>
          <p className="staff-nav-title">{t('staff.title')}</p>
          <ul>
            {SECTIONS.map(([path, key, labelKey]) => (
              <li key={key}>
                <NavLink end={path === ''} to={path ? `/staff/${path}` : '/staff'} className="staff-nav-link">
                  {t(labelKey || `staff.sections.${key}`)}
                </NavLink>
              </li>
            ))}
          </ul>
        </nav>
        <main className="staff-main">
          <Routes>
            <Route index element={<StaffDashboard />} />
            <Route path="reports" element={<StaffReports />} />
            <Route path="listings" element={<StaffListings />} />
            <Route path="accounts" element={<StaffAccounts />} />
            <Route path="accounts/:id" element={<StaffAccountDetail />} />
            <Route path="species" element={<StaffSpecies />} />
            <Route path="permits" element={<StaffPermits />} />
            <Route path="applications" element={<StaffApplications />} />
            <Route path="money" element={<StaffMoney />} />
            <Route path="shill-flags" element={<StaffShillFlags />} />
            <Route path="settings" element={<StaffSettings />} />
            <Route path="audit" element={<StaffAudit />} />
            <Route path="*" element={<p>{t('staff.notFound')}</p>} />
          </Routes>
        </main>
      </div>
    </div>
  );
}
