import "./DuplicateNotice.css";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { listingPagePath } from "../../api/listingsApi";

// Shown when the server stops a listing as a repost of one of the seller's own (error.duplicateOf):
// a link to the existing listing, and a way to say this really is a different animal.
export default function DuplicateNotice({ message, duplicateOf, onConfirm, onDiscard, busy = false }) {
  const { t } = useTranslation();
  return (
    <section className="duplicate-notice" role="alert">
      <h2>{t("duplicates.heading")}</h2>
      <p>{message}</p>
      <div className="duplicate-notice-actions">
        <Link to={listingPagePath(duplicateOf.id, duplicateOf.category)} className="duplicate-notice-primary">
          {t("duplicates.open", { title: duplicateOf.title })}
        </Link>
        <button type="button" onClick={onConfirm} disabled={busy}>{t("duplicates.postAnyway")}</button>
        {onDiscard && <button type="button" onClick={onDiscard} disabled={busy}>{t("duplicates.discard")}</button>}
      </div>
    </section>
  );
}
