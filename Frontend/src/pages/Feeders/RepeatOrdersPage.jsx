import '../Tools/ToolPage.css';
import '../LostFound/LostFound.css';
import './Feeders.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getRepeatOrders, moveRepeatOrder } from '../../api/keeperToolsApi';
import ContactFacts from '../../components/keeping/ContactFacts';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import SectionHeading from '../../components/ui/SectionHeading';
import usePageMeta from '../../hooks/usePageMeta';
import { movesFor } from './repeatOrderMoves';
import { formatDate } from '../../utils/auctionFormat';

const TONES = { requested: 'amber', active: 'moss', paused: 'teal', declined: 'clay', cancelled: 'clay' };

function OrderCard({ order, onMoved }) {
  const { t, i18n } = useTranslation();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const weeks = Math.round(order.everyDays / 7);
  const live = ['requested', 'active', 'paused'].includes(order.status);

  const move = async (action) => {
    if (action === 'cancel' && !window.confirm(t('repeatOrders.cancelConfirm'))) return;
    setBusy(true);
    setError('');
    try {
      onMoved(await moveRepeatOrder(order.id, action));
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="tool-card repeat-order">
      <div className="lost-found-badges">
        <span className="tool-badge" data-tone={TONES[order.status]}>{t(`repeatOrders.status.${order.status}`)}</span>
        <span className="tool-badge">{order.role === 'seller' ? t('repeatOrders.fromBuyer', { name: order.buyerName }) : t('repeatOrders.fromSeller', { name: order.sellerName })}</span>
      </div>
      <h3>{order.listingInfo ? <Link to={order.listingInfo.path}>{order.title}</Link> : order.title}</h3>
      <dl className="tool-facts">
        <div><dt>{t('repeatOrders.quantity')}</dt><dd>{order.quantity}</dd></div>
        <div><dt>{t('repeatOrders.every')}</dt><dd>{t('repeatOrders.everyWeeks', { count: weeks })}</dd></div>
        {live && <div><dt>{t('repeatOrders.nextDue')}</dt><dd>{formatDate(new Date(`${order.nextDue}T00:00:00`), i18n.resolvedLanguage)}</dd></div>}
      </dl>
      {order.note && <p className="lost-found-text tool-meta">{order.note}</p>}
      {order.contact && <ContactFacts contact={order.contact} />}
      {error && <p className="tool-error" role="alert">{error}</p>}
      {movesFor(order).length > 0 && (
        <div className="tool-actions">
          {movesFor(order).map((action, index) => (
            <button key={action} type="button" className={index === 0 && ['accept', 'resume'].includes(action) ? 'tool-primary' : undefined} disabled={busy} onClick={() => move(action)}>
              {t(`repeatOrders.moves.${action}`)}
            </button>
          ))}
        </div>
      )}
    </li>
  );
}

// Every feeder repeat order the keeper placed or received. Reminders go out the day before each
// delivery; nobody is charged through the site.
export default function RepeatOrdersPage() {
  const { t } = useTranslation();
  usePageMeta(t('repeatOrders.title'), t('repeatOrders.lead'));
  const [orders, setOrders] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { getRepeatOrders().then(setOrders).catch((caught) => { setError(caught.message); setOrders([]); }); }, []);
  const replace = (updated) => setOrders((current) => current.map((item) => (item.id === updated.id ? updated : item)));

  const live = (orders || []).filter((order) => ['requested', 'active', 'paused'].includes(order.status));
  const ended = (orders || []).filter((order) => !live.includes(order));

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero title={t('repeatOrders.title')} lead={t('repeatOrders.lead')} scene="shop" tone="amber" actions={<Link to="/feeders">{t('repeatOrders.browse')}</Link>} />
        {error && <p className="tool-error" role="alert">{error}</p>}
        {orders === null && <p className="tool-meta" role="status">{t('sellerTools.loading')}</p>}
        {orders && orders.length === 0 && (
          <EmptyState scene="shop" color="amber" title={t('repeatOrders.empty')} actions={<Link className="empty-state-primary" to="/feeders">{t('repeatOrders.browse')}</Link>}>
            {t('repeatOrders.emptyHint')}
          </EmptyState>
        )}
        {live.length > 0 && (
          <section aria-labelledby="repeat-live">
            <SectionHeading id="repeat-live" title={t('repeatOrders.current')} count={live.length} />
            <ul className="tool-list">{live.map((order) => <OrderCard key={order.id} order={order} onMoved={replace} />)}</ul>
          </section>
        )}
        {ended.length > 0 && (
          <section aria-labelledby="repeat-ended">
            <SectionHeading id="repeat-ended" title={t('repeatOrders.ended')} count={ended.length} />
            <ul className="tool-list">{ended.map((order) => <OrderCard key={order.id} order={order} onMoved={replace} />)}</ul>
          </section>
        )}
      </div>
    </div>
  );
}
