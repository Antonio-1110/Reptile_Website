import { useCallback, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { getMoney, moneyAction } from '../../../api/staffApi';
import { formatMoney } from '../../../utils/auctionFormat';
import { errorText } from '../../../utils/errorState';
import useStaffLoad, { runAction } from '../useStaffLoad';
import { ReasonAction, StaffState, When } from './StaffParts';

// Money waiting on staff: payments to confirm by hand (no payment gateway yet), sellers to pay out,
// and disputed sales.
export default function StaffMoney() {
  const { t, i18n } = useTranslation();
  const state = useStaffLoad(useCallback(() => getMoney(), []));
  const [errors, setErrors] = useState({});
  const data = state.data;

  const act = (item, action, reason) => runAction(() => moneyAction(item, action, reason), {
    onDone: () => state.reload(),
    onError: (error) => setErrors((current) => ({ ...current, [`${item.kind}-${item.id}`]: error })),
  });

  const group = (key, items, actions) => (
    <>
      <h2>{t(`staff.money.${key}`)}</h2>
      {items.length === 0 ? <p className="staff-empty">{t('staff.money.none')}</p> : (
        <ul className="staff-cards">
          {items.map((item) => (
            <li key={`${item.kind}-${item.id}`} className="staff-card">
              <p>
                <strong>{formatMoney(item.amount, 'TWD', i18n.resolvedLanguage)}</strong>{' · '}
                {t(`staff.money.kind.${item.kind}`)}{' · '}{item.account}{' · '}
                {t('staff.money.auction', { id: item.auction })}{' · '}<When value={item.created_at} />
              </p>
              {item.problem && <p className="staff-quote">{item.problem}</p>}
              <div className="staff-actions">{actions(item)}</div>
              {errors[`${item.kind}-${item.id}`] && <p role="alert" className="staff-error">{errorText(t, errors[`${item.kind}-${item.id}`])}</p>}
            </li>
          ))}
        </ul>
      )}
    </>
  );

  return (
    <section aria-labelledby="staff-money-title">
      <h1 id="staff-money-title">{t('staff.sections.money')}</h1>
      <p className="staff-intro">{t('staff.money.intro')}</p>
      <StaffState state={state} />
      {data && (
        <>
          {group('payments', data.payments, (item) => <ReasonAction label={t('staff.money.markPaid')} onConfirm={(reason) => act(item, 'mark-paid', reason)} />)}
          {group('payouts', data.payouts, (item) => <ReasonAction label={t('staff.money.markPaidOut')} onConfirm={(reason) => act(item, 'mark-paid', reason)} />)}
          {group('disputes', data.disputes, (item) => (
            <>
              <ReasonAction label={t('staff.money.refundBuyer')} requireReason danger onConfirm={(reason) => act(item, 'refund-buyer', reason)} />
              <ReasonAction label={t('staff.money.completeSale')} requireReason onConfirm={(reason) => act(item, 'complete-sale', reason)} />
            </>
          ))}
        </>
      )}
    </section>
  );
}
