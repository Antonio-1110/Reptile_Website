import './Footer.css';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import ThemePicker from '../ui/ThemePicker';

export default function Footer() {
  const { t } = useTranslation();
  return (
    <footer className="site-footer">
      <span>{t('legal.copyright', { year: new Date().getFullYear() })}</span>
      <nav aria-label={t('legal.footerNav')}>
        <Link to="/sell-on-reptilian">{t('sellOnReptilian.footerLink')}</Link>
        <Link to="/tools/pairing-calculator">{t('pairing.footerLink')}</Link>
        <Link to="/wanted">{t('sellerTools.wanted.title')}</Link>
        <Link to="/hatches">{t('hatches.title')}</Link>
        <Link to="/rehoming">{t('rehoming.title')}</Link>
        <Link to="/expos">{t('sellerTools.expos.title')}</Link>
        <Link to="/vets">{t('vets.footerLink')}</Link>
        <Link to="/privacy">{t('legal.privacyLink')}</Link>
        <Link to="/terms">{t('legal.termsLink')}</Link>
      </nav>
      <div className="site-footer-theme">
        <ThemePicker compact />
      </div>
    </footer>
  );
}
