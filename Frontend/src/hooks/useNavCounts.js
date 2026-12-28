import { useEffect, useState } from 'react';
import { useLocation } from 'react-router';
import { getUnreadAlertCount } from '../api/alertsApi';
import { getWaitingInquiryCount } from '../api/listingsApi';
import { DEALS_CHANGED, getDealSummary } from '../api/dealsApi';

// Fired by the Inquiries page after the seller marks one replied, so the counts drop at once.
export const INQUIRIES_CHANGED = 'reptilian:inquiries-changed';
// Fired by the Alerts page once it has marked the alerts read.
export const ALERTS_CHANGED = 'reptilian:alerts-changed';

const NONE = { inquiries: 0, alerts: 0, deals: 0 };

// What is waiting for the signed-in user, for the header's bell, "My account" and the phone tab bar.
// Inquiries (#91) and most alerts (#59) reach users only on the site, so these counts are how they
// find out. Small count queries per page change; a failure just leaves a count as it was.
export default function useNavCounts(signedIn = true) {
  const { pathname } = useLocation();
  const [counts, setCounts] = useState(NONE);

  useEffect(() => {
    if (!signedIn) return undefined;
    let active = true;
    const set = (key) => (value) => active && setCounts((current) => ({ ...current, [key]: value }));
    const refreshInquiries = () => getWaitingInquiryCount().then(set('inquiries')).catch(() => {});
    const refreshAlerts = () => getUnreadAlertCount().then(set('alerts')).catch(() => {});
    // Offers waiting on the user's answer plus reserved deals (deals app).
    const refreshDeals = () => getDealSummary().then((summary) => set('deals')(summary.total)).catch(() => {});
    refreshInquiries();
    refreshAlerts();
    refreshDeals();
    window.addEventListener(INQUIRIES_CHANGED, refreshInquiries);
    window.addEventListener(ALERTS_CHANGED, refreshAlerts);
    window.addEventListener(DEALS_CHANGED, refreshDeals);
    return () => {
      active = false;
      window.removeEventListener(INQUIRIES_CHANGED, refreshInquiries);
      window.removeEventListener(ALERTS_CHANGED, refreshAlerts);
      window.removeEventListener(DEALS_CHANGED, refreshDeals);
    };
  }, [pathname, signedIn]);

  return counts;
}
