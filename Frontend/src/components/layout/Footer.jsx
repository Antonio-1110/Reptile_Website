import './Footer.css';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import ThemePicker from '../ui/ThemePicker';

export default function Footer() {
  const { t } = useTranslation();
  const groups = [
    ['market', [
      ['/marketplace', t('siteFooter.browse')],
      ['/sell', t('siteFooter.post')],
      ['/sell-on-reptilian', t('sellOnReptilian.footerLink')],
      ['/rehoming', t('rehoming.title')],
    ]],
    ['community', [
      ['/wanted', t('sellerTools.wanted.title')],
      ['/hatches', t('hatches.title')],
      ['/expos', t('sellerTools.expos.title')],
    ]],
    ['care', [
      ['/vets', t('vets.footerLink')],
      ['/tools/pairing-calculator', t('pairing.footerLink')],
      ['/passports', t('siteFooter.passports')],
    ]],
    ['legal', [
      ['/privacy', t('legal.privacyLink')],
      ['/terms', t('legal.termsLink')],
    ]],
  ];
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="site-footer-brand">
          <p className="site-footer-name" translate="no">Reptilian</p>
          <p>{t('siteFooter.tagline')}</p>
        </div>
        <nav aria-label={t('siteFooter.navLabel')}>
          {groups.map(([key, links]) => (
            <div key={key} className="site-footer-group">
              <h2>{t(`siteFooter.${key}`)}</h2>
              <ul>
                {links.map(([to, label]) => <li key={to}><Link to={to}>{label}</Link></li>)}
              </ul>
            </div>
          ))}
        </nav>
        <div className="site-footer-base">
          <span>{t('legal.copyright', { year: new Date().getFullYear() })}</span>
          <ThemePicker compact />
        </div>
      </div>
    </footer>
  );
}
