import "./GeneNameFeedback.css";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, useLocation } from "react-router";
import { isLoggedIn } from "../../api/authApi";
import { suggestGeneName } from "../../api/geneticsApi";
import { errorText, toErrorState } from "../../utils/errorState";
import { geneOptionLabel } from "../../utils/geneNames";

// The Chinese gene names come from us, not the hobby, so keepers can tell us what they really call a
// morph. Suggestions go to staff (admin: Gene name suggestions); nothing changes on the site until
// staff use one.
export default function GeneNameFeedback({ genes }) {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [geneId, setGeneId] = useState("");
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [sent, setSent] = useState(false);
  const formId = useId();
  const gene = genes.find((item) => String(item.id) === geneId);

  const submit = async (event) => {
    event.preventDefault();
    if (!geneId) return setError({ key: "geneNameFeedback.chooseGene" });
    if (!name.trim()) return setError({ key: "geneNameFeedback.typeName" });
    setBusy(true);
    setError(null);
    try {
      await suggestGeneName(Number(geneId), name.trim(), note.trim());
      setSent(true);
      setName("");
      setNote("");
    } catch (caught) {
      setError(toErrorState(caught, "geneNameFeedback.error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="gene-name-feedback" aria-labelledby={`${formId}-title`}>
      <div className="gene-name-feedback-head">
        <h2 id={`${formId}-title`}>{t("geneNameFeedback.title")}</h2>
        <p>{t("geneNameFeedback.intro")}</p>
        {!open && (
          <button type="button" onClick={() => { setOpen(true); setSent(false); }} aria-controls={formId} aria-expanded="false">
            {t("geneNameFeedback.open")}
          </button>
        )}
      </div>
      {open && !isLoggedIn() && (
        <p id={formId} className="gene-name-feedback-signin">
          <Link to={`/signin?next=${encodeURIComponent(location.pathname)}`}>{t("geneNameFeedback.signIn")}</Link>
        </p>
      )}
      {open && isLoggedIn() && (
        <form id={formId} className="tool-form gene-name-feedback-form" onSubmit={submit} noValidate>
          <div className="tool-form-row">
            <label>
              {t("geneNameFeedback.gene")}
              <select value={geneId} onChange={(event) => { setGeneId(event.target.value); setSent(false); }}>
                <option value="">{t("geneNameFeedback.chooseGene")}</option>
                {genes.map((item) => <option key={item.id} value={item.id}>{geneOptionLabel(item, i18n.resolvedLanguage)}</option>)}
              </select>
            </label>
            <label>
              {t("geneNameFeedback.name")}
              <input value={name} maxLength={60} onChange={(event) => { setName(event.target.value); setSent(false); }} />
            </label>
          </div>
          {gene && (
            <p className="gene-name-feedback-current">
              {gene.nameZh ? t("geneNameFeedback.current", { name: gene.nameZh }) : t("geneNameFeedback.noName")}
            </p>
          )}
          <label>
            {t("geneNameFeedback.note")}
            <input value={note} maxLength={300} onChange={(event) => setNote(event.target.value)} placeholder={t("geneNameFeedback.notePlaceholder")} />
          </label>
          {error && <p className="tool-error" role="alert">{errorText(t, error)}</p>}
          {sent && <p className="tool-success" role="status">{t("geneNameFeedback.thanks")}</p>}
          <div className="tool-actions">
            <button type="submit" className="tool-primary" disabled={busy}>{busy ? t("geneNameFeedback.sending") : t("geneNameFeedback.send")}</button>
            <button type="button" onClick={() => { setOpen(false); setError(null); }} disabled={busy}>{t("geneNameFeedback.close")}</button>
          </div>
        </form>
      )}
    </section>
  );
}
