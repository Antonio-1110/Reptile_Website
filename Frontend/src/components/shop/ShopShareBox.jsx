import "./ShopShareBox.css";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { lineShareShopHref, shopLinkLabel, shopUrl } from "../../utils/shopLink";

// The shop's short link with "Copy link" and "Share on LINE", so a seller (or a happy buyer) can post it
// in LINE and Facebook groups.
export default function ShopShareBox({ username, displayName, className = "" }) {
  const { t } = useTranslation();
  const [copyState, setCopyState] = useState(""); // "", "copied" or "failed"

  useEffect(() => {
    if (copyState !== "copied") return undefined;
    const timer = setTimeout(() => setCopyState(""), 2500);
    return () => clearTimeout(timer);
  }, [copyState]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(shopUrl(username));
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  };

  return (
    <div className={`shop-share ${className}`.trim()}>
      <p className="shop-share-label">{t("shop.share.heading")}</p>
      <div className="shop-share-row">
        <a className="shop-share-link" href={shopUrl(username)}>{shopLinkLabel(username)}</a>
        <button type="button" className="shop-share-button" onClick={copy}>
          {copyState === "copied" ? t("shop.share.copied") : t("shop.share.copy")}
        </button>
        <a
          className="shop-share-button shop-share-line"
          href={lineShareShopHref(t, { username, displayName })}
          target="_blank"
          rel="noopener noreferrer"
        >
          {t("shop.share.line")}
        </a>
      </div>
      {/* Announced to screen readers; the button text changes too. */}
      <p className="shop-share-status" role="status">
        {copyState === "copied" && t("shop.share.copied")}
        {copyState === "failed" && t("shop.share.copyFailed")}
      </p>
    </div>
  );
}
