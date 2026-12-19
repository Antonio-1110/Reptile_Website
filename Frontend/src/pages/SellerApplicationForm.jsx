import "./SellerApplicationForm.css";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { submitSellerApplication } from "../api/sellerApplicationApi";

const FIELDS = { shopName: "shop_name", animals: "animals", links: "links" };

// Asking staff for a bigger plan. Nothing changes until staff approve it in the admin; the seller hears
// back in their alerts.
export default function SellerApplicationForm({ plan, planName, onSubmitted, onCancel }) {
  const { t } = useTranslation();
  const [values, setValues] = useState({ shopName: "", animals: "", links: "" });
  const [submitting, setSubmitting] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [formError, setFormError] = useState("");

  const firstField = useRef(null);

  // The form opens below the plans, off screen on a phone: bring it into view, ready to type.
  useEffect(() => {
    firstField.current?.scrollIntoView?.({ block: "center" });
    firstField.current?.focus({ preventScroll: true });
  }, []);

  const update = (field) => (event) => setValues((current) => ({ ...current, [field]: event.target.value }));

  const handleSubmit = async (event) => {
    event.preventDefault();
    setSubmitting(true);
    setFieldErrors({});
    setFormError("");
    try {
      onSubmitted(await submitSellerApplication({ plan, ...values }));
    } catch (error) {
      const fields = Object.fromEntries(
        Object.entries(FIELDS).filter(([, apiField]) => error.fields?.[apiField])
          .map(([field, apiField]) => [field, error.fields[apiField]]),
      );
      setFieldErrors(fields);
      // Field problems show under their field; anything else (e.g. one already waiting) goes on top.
      if (!Object.keys(fields).length) setFormError(error.message || t("sellerApplication.error"));
      setSubmitting(false);
    }
  };

  const field = (name, input) => (
    <div className="seller-application-field">
      <label htmlFor={`seller-application-${name}`}>
        {t(`sellerApplication.${name}`)}
        {name !== "links" && <span className="seller-application-required" aria-hidden="true"> *</span>}
      </label>
      {input}
      {fieldErrors[name] && (
        <p id={`seller-application-${name}-error`} className="seller-application-field-error">{fieldErrors[name]}</p>
      )}
    </div>
  );

  const inputProps = (name) => ({
    id: `seller-application-${name}`,
    value: values[name],
    onChange: update(name),
    "aria-invalid": fieldErrors[name] ? true : undefined,
    "aria-describedby": fieldErrors[name] ? `seller-application-${name}-error` : undefined,
  });

  return (
    <form className="seller-application" onSubmit={handleSubmit} aria-labelledby="seller-application-title">
      <h2 id="seller-application-title" className="seller-application-title">
        {t("sellerApplication.formTitle", { plan: planName })}
      </h2>
      <p className="seller-application-intro">{t("sellerApplication.formIntro")}</p>
      {formError && <p role="alert" className="seller-application-error">{formError}</p>}
      {field("shopName", <input ref={firstField} type="text" maxLength={100} required autoComplete="organization" {...inputProps("shopName")} />)}
      {field("animals", (
        <textarea rows={4} maxLength={1000} required placeholder={t("sellerApplication.animalsPlaceholder")} {...inputProps("animals")} />
      ))}
      {field("links", (
        <input type="text" maxLength={300} placeholder={t("sellerApplication.linksPlaceholder")} {...inputProps("links")} />
      ))}
      <div className="seller-application-actions">
        <button type="submit" className="seller-application-submit" disabled={submitting}>
          {t(submitting ? "sellerApplication.submitting" : "sellerApplication.submit")}
        </button>
        <button type="button" className="seller-application-cancel" onClick={onCancel} disabled={submitting}>
          {t("sellerApplication.cancel")}
        </button>
      </div>
    </form>
  );
}
