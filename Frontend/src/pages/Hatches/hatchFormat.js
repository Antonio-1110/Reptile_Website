import { formatMoney } from '../../utils/auctionFormat';

export function formatHatchMonth(date, language) {
  if (!date) return '';
  const [year, month] = date.split('-').map(Number);
  return new Intl.DateTimeFormat(language === 'zh' ? 'zh-TW' : 'en', { year: 'numeric', month: 'long' }).format(new Date(year, month - 1, 1));
}

export function priceText(t, plan, language) {
  const money = (amount) => formatMoney(amount, 'TWD', language);
  if (plan.priceFrom != null && plan.priceTo != null && plan.priceFrom !== plan.priceTo) {
    return t('hatches.priceRange', { from: money(plan.priceFrom), to: money(plan.priceTo) });
  }
  const single = plan.priceFrom ?? plan.priceTo;
  return single != null ? t('hatches.price', { price: money(single) }) : '';
}
