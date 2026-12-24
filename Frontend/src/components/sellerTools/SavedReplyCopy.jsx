import "./SavedReplyCopy.css";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { fillSavedReply } from "../../api/sellerToolsApi";

// Copies one of the seller's saved replies, with {listing} and {buyer} filled in, to paste into a LINE
// chat or a message. `replies` is the seller's list (null while loading); nothing is sent from here.
export default function SavedReplyCopy({ replies, listingTitle = "", buyerName = "" }) {
  const { t } = useTranslation();
  const selectId = useId();
  const [chosen, setChosen] = useState("");
  const [state, setState] = useState("");

  if (!replies) return null;
  if (replies.length === 0) {
    return <p className="saved-reply-copy-empty"><Link to="/seller-tools">{t("savedReplies.setUp")}</Link></p>;
  }

  const copy = async () => {
    const reply = replies.find((item) => String(item.id) === chosen) || replies[0];
    try {
      await navigator.clipboard.writeText(fillSavedReply(reply.body, { listing: listingTitle, buyer: buyerName }));
      setState("copied");
    } catch {
      setState("failed");
    }
  };

  return (
    <div className="saved-reply-copy">
      <label htmlFor={selectId}>{t("savedReplies.copyLabel")}</label>
      <select id={selectId} value={chosen || String(replies[0].id)} onChange={(event) => { setChosen(event.target.value); setState(""); }}>
        {replies.map((reply) => <option key={reply.id} value={reply.id}>{reply.title}</option>)}
      </select>
      <button type="button" onClick={copy}>{t("savedReplies.copy")}</button>
      <span role="status" className="saved-reply-copy-state">
        {state === "copied" && t("savedReplies.copied")}
        {state === "failed" && t("savedReplies.copyFailed")}
      </span>
    </div>
  );
}
