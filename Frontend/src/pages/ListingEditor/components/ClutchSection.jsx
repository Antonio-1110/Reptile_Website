import { useTranslation } from "react-i18next";
import "./ListingFormSection.css";
import "./ClutchSection.css";
import { LISTING_LIMITS } from "../../../constants/listingLimits";
import { CLUTCH_MIN_ANIMALS, newClutchRow } from "../clutchRows";

const SEX_OPTIONS = ["male", "female", "unsexed"];
const STATUS_OPTIONS = ["available", "reserved", "sold"];

// `rows` is the editor's clutch; `maxAnimals` comes from the seller's profile (max_clutch_animals).
// Until the profile loads there's no cap here; the server still enforces it.
export default function ClutchSection({ isClutch, rows, maxAnimals, onToggle, onRowsChange }) {
  const { t } = useTranslation();
  const max = maxAnimals || Infinity;

  const updateRow = (key, field, value) => {
    onRowsChange(rows.map((row) => (row.key === key ? { ...row, [field]: value } : row)));
  };
  const removeRow = (key) => onRowsChange(rows.filter((row) => row.key !== key));
  const addRow = () => {
    // A new animal starts with the last one's morph and price, since siblings often share them.
    const last = rows[rows.length - 1];
    onRowsChange([...rows, newClutchRow(last ? { genetics: last.genetics, price: last.price } : {})]);
  };

  return (
    <section className="listing-form-section listing-form-section--divided clutch-section">
      <label className="listing-form-check-card clutch-toggle">
        <input type="checkbox" className="listing-form-checkbox" checked={isClutch} onChange={(event) => onToggle(event.target.checked)} />
        <span>
          <strong>{t("clutch.toggle")}</strong>
          <span className="listing-form-hint clutch-toggle-hint">{t("clutch.toggleHint")}</span>
        </span>
      </label>

      {isClutch && (
        <>
          <div className="clutch-heading-row">
            <h2 className="listing-form-section-title">{t("clutch.heading")}</h2>
            {maxAnimals && <span className="listing-form-hint">{t("clutch.count", { count: rows.length, max: maxAnimals })}</span>}
          </div>
          <p className="listing-form-hint">{t("clutch.intro")}</p>
          <ol className="clutch-rows">
            {rows.map((row, index) => {
              const number = index + 1;
              const id = (field) => `clutch-${row.key}-${field}`;
              return (
                <li key={row.key} className="clutch-row">
                  <fieldset>
                    <legend className="clutch-row-title">{row.label.trim() || t("clutch.animalHeading", { number })}</legend>
                    <div className="clutch-row-grid">
                      <div>
                        <label htmlFor={id("label")} className="listing-form-label">{t("clutch.label")}</label>
                        <input id={id("label")} type="text" maxLength={40} value={row.label} onChange={(event) => updateRow(row.key, "label", event.target.value)} className="listing-form-input listing-form-input--fixed" placeholder={t("clutch.labelPlaceholder")} />
                      </div>
                      <div>
                        <label htmlFor={id("sex")} className="listing-form-label">{t("clutch.sex")}</label>
                        <select id={id("sex")} value={row.sex} onChange={(event) => updateRow(row.key, "sex", event.target.value)} className="listing-form-input listing-form-input--fixed">
                          {SEX_OPTIONS.map((sex) => <option key={sex} value={sex}>{t(`createListing.sex.${sex}`)}</option>)}
                        </select>
                      </div>
                      <div className="clutch-row-morph">
                        <label htmlFor={id("genetics")} className="listing-form-label">{t("clutch.morph")}</label>
                        <input id={id("genetics")} type="text" maxLength={LISTING_LIMITS.geneticsLength} value={row.genetics} onChange={(event) => updateRow(row.key, "genetics", event.target.value)} className="listing-form-input listing-form-input--fixed" placeholder={t("clutch.morphPlaceholder")} />
                      </div>
                      <div>
                        <label htmlFor={id("price")} className="listing-form-label">{t("clutch.price")}</label>
                        <input id={id("price")} type="number" min="0" max={LISTING_LIMITS.price} value={row.price} onChange={(event) => updateRow(row.key, "price", event.target.value)} className="listing-form-input listing-form-input--fixed" />
                      </div>
                      <div>
                        <label htmlFor={id("status")} className="listing-form-label">{t("clutch.status")}</label>
                        <select id={id("status")} value={row.status} onChange={(event) => updateRow(row.key, "status", event.target.value)} className="listing-form-input listing-form-input--fixed">
                          {STATUS_OPTIONS.map((status) => <option key={status} value={status}>{t(`listingStatus.${status}`)}</option>)}
                        </select>
                      </div>
                    </div>
                    <button type="button" className="clutch-remove" onClick={() => removeRow(row.key)} aria-label={t("clutch.removeLabel", { number })}>
                      {t("clutch.remove")}
                    </button>
                  </fieldset>
                </li>
              );
            })}
          </ol>
          {rows.length < max
            ? <button type="button" className="clutch-add" onClick={addRow}>{t("clutch.add")}</button>
            : <p className="listing-form-hint">{t("clutch.tooMany", { max })}</p>}
          {rows.length < CLUTCH_MIN_ANIMALS && <p className="listing-form-error" role="alert">{t("clutch.tooFew")}</p>}
        </>
      )}
    </section>
  );
}
