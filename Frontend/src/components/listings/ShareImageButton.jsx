import "./ShareImageButton.css";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import useDialogFocus from "../../hooks/useDialogFocus";
import { sharePhotoUrl } from "../../api/listingsApi";
import { getLocationLabel } from "../../constants/locations";
import { formatMoney } from "../../utils/auctionFormat";
import { listingShareUrl } from "../../utils/lineShare";
import { drawShareImage, loadImage, shareImageLines } from "../../utils/shareImage";

function ShareImageDialog({ listing: openedWith, onClose }) {
  const { t, i18n } = useTranslation();
  // Drawn as the listing was when the dialog opened: the page re-renders (a ticking clock) with a new
  // object each time, which would otherwise redraw the picture over and over.
  const [listing] = useState(openedWith);
  const dialogRef = useRef(null);
  const titleId = useId();
  const [state, setState] = useState({ status: "drawing", url: "", file: null });
  useDialogFocus(dialogRef, onClose);

  useEffect(() => {
    let cancelled = false;
    let objectUrl = "";
    const category = listing.category === "equipment" ? "equipment" : "live_animal";
    const draw = async () => {
      const photo = await loadImage(sharePhotoUrl(listing, category)).catch(() => null);
      const hasPrice = listing.price != null && listing.price !== "";
      const lines = shareImageLines(t, {
        title: listing.title,
        genes: listing.genes || [],
        sexKey: listing.sexKey === "male" || listing.sexKey === "female" ? listing.sexKey : "",
        priceText: listing.isRehoming ? t("rehoming.free") : hasPrice ? formatMoney(listing.price, "TWD", i18n.language) : t("lineShare.priceOnRequest"),
        locationText: listing.location ? getLocationLabel(t, listing.location) : "",
      });
      const fontFamily = getComputedStyle(document.body).fontFamily || "sans-serif";
      await document.fonts?.ready;
      const blob = await drawShareImage(document.createElement("canvas"), {
        photo, lines, url: listingShareUrl(listing.id, category), fontFamily,
      });
      if (cancelled) return;
      objectUrl = URL.createObjectURL(blob);
      const file = new File([blob], `reptilian-${category === "equipment" ? "equipment" : "listing"}-${listing.id}.png`, { type: "image/png" });
      setState({ status: "ready", url: objectUrl, file });
    };
    draw().catch(() => !cancelled && setState({ status: "error", url: "", file: null }));
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [listing, t, i18n.language]);

  const canShareFile = Boolean(state.file && navigator.canShare?.({ files: [state.file] }));

  const share = async () => {
    try {
      await navigator.share({ files: [state.file], title: listing.title });
    } catch {
      // Closing the share sheet isn't an error worth showing.
    }
  };

  return (
    <div className="share-image-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div ref={dialogRef} className="share-image-dialog" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{t("shareImage.title")}</h2>
        <p className="share-image-hint">{t("shareImage.hint")}</p>
        {state.status === "drawing" && <p role="status" className="share-image-status">{t("shareImage.drawing")}</p>}
        {state.status === "error" && <p role="alert" className="share-image-error">{t("shareImage.error")}</p>}
        {state.status === "ready" && <img src={state.url} alt={t("shareImage.previewAlt", { title: listing.title })} className="share-image-preview" />}
        <div className="share-image-actions">
          <button type="button" className="share-image-action" onClick={onClose}>{t("shareImage.close")}</button>
          {state.status === "ready" && (
            <a href={state.url} download={state.file.name} className="share-image-action">{t("shareImage.download")}</a>
          )}
          {canShareFile && (
            <button type="button" className="share-image-action is-primary" onClick={share}>{t("shareImage.share")}</button>
          )}
        </div>
      </div>
    </div>
  );
}

// "Share image": a picture of the listing (photo, morph, price, QR code) to post in LINE or Facebook
// groups. `listing` needs id, category, title, price, location, image, genes, sexKey and isRehoming.
export default function ShareImageButton({ listing, className = "" }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={`share-image-button ${className}`.trim()} onClick={() => setOpen(true)}>
        {t("shareImage.button")}
      </button>
      {open && <ShareImageDialog listing={listing} onClose={() => setOpen(false)} />}
    </>
  );
}
