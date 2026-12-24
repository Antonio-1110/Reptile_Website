import { useTranslation } from "react-i18next";
import { LOCATION_KEYS } from "../../../constants/locations";
import "./ListingFormSection.css";
import "./LogisticsSection.css";
import RequiredMark from "./RequiredMark";

const shippingMethods = ["localPickup", "shipping"];

export default function LogisticsSection({ formData, onChange, onShippingChange }) {
  const { t } = useTranslation();

  return (
    <section className="listing-form-section listing-form-section--divided">
      <h2 className="listing-form-section-title">{t("createListing.logistics.title")}</h2>
      <div>
        <label htmlFor="listing-location" className="listing-form-label">{t("createListing.logistics.location")}<RequiredMark /></label>
        <select id="listing-location" name="location" value={formData.location} onChange={onChange} className="listing-form-input" required>
          <option value="">{t("createListing.logistics.locationPlaceholder")}</option>
          {LOCATION_KEYS.map((location) => <option key={location} value={location}>{t(`locations.${location}`)}</option>)}
        </select>
      </div>
      <fieldset>
        <legend className="listing-form-label">{t("createListing.logistics.shipping")}</legend>
        <div className="listing-form-choices">
          {shippingMethods.map((method) => (
            <label key={method} className="listing-form-check-card">
              <input type="checkbox" checked={formData.shippingMethods.includes(method)} onChange={() => onShippingChange(method)} className="listing-form-checkbox" />
              {t(`createListing.shipping.${method}`)}
            </label>
          ))}
        </div>
      </fieldset>
      {/* Swaps: a rehoming is free, so it has nothing to trade for. */}
      {!(formData.category === "live_animal" && formData.isRehoming) && (
        <div className="logistics-trades">
          <label className="listing-form-check-card">
            <input type="checkbox" name="openToTrades" checked={Boolean(formData.openToTrades)} onChange={onChange} className="listing-form-checkbox" aria-describedby="listing-trades-hint" />
            <span>{t("deals.trades.toggle")}</span>
          </label>
          <p id="listing-trades-hint" className="listing-form-hint">{t("deals.trades.hint")}</p>
          {formData.openToTrades && (
            <>
              <label htmlFor="listing-trade-wants" className="listing-form-label">{t("deals.trades.wantsLabel")}</label>
              <input id="listing-trade-wants" name="tradeWants" type="text" maxLength={300} value={formData.tradeWants || ""} onChange={onChange} className="listing-form-input" placeholder={t("deals.trades.wantsPlaceholder")} />
            </>
          )}
        </div>
      )}
      <label className="logistics-compliance">
        <input type="checkbox" name="legalAgreed" checked={formData.legalAgreed} onChange={onChange} className="logistics-compliance-checkbox" required />
        <span>{t("createListing.logistics.compliance")}</span>
      </label>
    </section>
  );
}
