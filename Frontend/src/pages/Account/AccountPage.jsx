import './AccountPage.css';
import { useTranslation } from 'react-i18next';
import { AccountLinkGroups } from '../../components/layout/AccountMenu';
import PageHero from '../../components/ui/PageHero';
import { logout } from '../../api/authApi';
import useNavCounts from '../../hooks/useNavCounts';

// The phone's My account tab: the same pages as the header's "My account" panel, as a full page.
export default function AccountPage() {
  const { t } = useTranslation();
  const counts = useNavCounts();
  // Signing out reloads the app rather than navigating, so nothing from the old session lingers.
  const handleSignOut = async () => {
    await logout();
    window.location.href = '/marketplace';
  };

  return (
    <div className="tool-page">
      <div className="tool-page-inner tool-page-inner--narrow account-page">
        <PageHero title={t('accountMenu.toggle')} lead={t('navBar.accountLead')} />
        <AccountLinkGroups counts={counts} onSignOut={handleSignOut} />
      </div>
    </div>
  );
}
