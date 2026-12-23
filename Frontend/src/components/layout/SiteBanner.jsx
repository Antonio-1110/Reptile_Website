import './SiteBanner.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getSiteBanner } from '../../api/siteApi';

// Staff's site-wide notice (maintenance, a scam warning), in the visitor's language.
export default function SiteBanner() {
  const { i18n } = useTranslation();
  const [banner, setBanner] = useState(null);

  useEffect(() => {
    let active = true;
    getSiteBanner().then((result) => active && setBanner(result)).catch(() => {});
    return () => { active = false; };
  }, []);

  if (!banner?.active) return null;
  const message = i18n.resolvedLanguage === 'zh' ? banner.message_zh : banner.message_en;
  if (!message) return null;
  return (
    <div className={`site-banner is-${banner.level}`} role={banner.level === 'warning' ? 'alert' : 'status'}>
      <p>{message}</p>
    </div>
  );
}
