import './SalePricePrompt.css';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { recordSalePrice } from '../../api/sellerToolsApi';

// Asked right after a seller marks a listing sold. Optional: the price only feeds anonymous market
// statistics (price guides), so skipping is fine.
export default function SalePricePrompt({ listing, onDone }) {
  const { t } = useTranslation();
  const [amount, setAmount] = useState(listing.price ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const save = async (event) => {
    event.preventDefault();
    if (!(Number(amount) > 0)) {
      setError(t('sellerTools.salePrice.invalid'));
      return;
    }
    setSaving(true);
    setError('');
    try {
      await recordSalePrice(listing.id, listing.category, amount);
      onDone(true);
    } catch (saveError) {
      setError(saveError.message || t('sellerTools.salePrice.error'));
      setSaving(false);
    }
  };

  return (
    <form className="sale-price-prompt" onSubmit={save}>
      <label>
        <span>{t('sellerTools.salePrice.question')}</span>
        <input
          type="number"
          inputMode="decimal"
          min="1"
          step="any"
          value={amount}
          onChange={(event) => setAmount(event.target.value)}
          aria-describedby={`sale-price-hint-${listing.category}-${listing.id}`}
        />
      </label>
      <p id={`sale-price-hint-${listing.category}-${listing.id}`} className="sale-price-prompt-hint">{t('sellerTools.salePrice.hint')}</p>
      {error && <p className="sale-price-prompt-error" role="alert">{error}</p>}
      <div className="sale-price-prompt-actions">
        <button type="submit" disabled={saving}>{saving ? t('sellerTools.saving') : t('sellerTools.salePrice.save')}</button>
        <button type="button" className="sale-price-prompt-skip" onClick={() => onDone(false)}>{t('sellerTools.salePrice.skip')}</button>
      </div>
    </form>
  );
}
