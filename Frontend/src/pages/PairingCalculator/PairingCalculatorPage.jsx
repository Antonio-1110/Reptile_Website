import "../Tools/ToolPage.css";
import "./PairingCalculatorPage.css";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { calculatePairing, GENE_STATES, getGenes } from "../../api/geneticsApi";
import { getSpecies } from "../../api/listingsApi";
import ReptileArt from "../../components/art/ReptileArt";
import { speciesKind, speciesTone } from "../../components/art/speciesArt";
import EmptyState from "../../components/ui/EmptyState";
import "../../components/ui/PageHero.css";
import SectionHeading from "../../components/ui/SectionHeading";
import usePageMeta from "../../hooks/usePageMeta";
import { toErrorState, errorText } from "../../utils/errorState";
import { geneLabel, geneOptionLabel, geneTwoCopyLabel } from "../../utils/geneNames";
import GeneNameFeedback from "./GeneNameFeedback";
import SpeciesPicker from "./SpeciesPicker";

const POSSIBLE_HET_CHANCES = [0.5, 0.66];
const STEPS = ["species", "genes", "odds"];

function ParentPanel({ label, symbol, tone, genes, parent, onChange }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const [pick, setPick] = useState("");
  const available = genes.filter((gene) => !parent.some((entry) => entry.gene === gene.id));
  const add = () => {
    const gene = genes.find((item) => String(item.id) === pick);
    if (!gene) return;
    onChange([...parent, { gene: gene.id, state: GENE_STATES[gene.inheritance][0], chance: 0.5 }]);
    setPick("");
  };
  const update = (index, changes) => onChange(parent.map((entry, i) => (i === index ? { ...entry, ...changes } : entry)));
  const remove = (index) => onChange(parent.filter((_, i) => i !== index));

  return (
    <section className="tool-card pairing-parent" aria-label={label}>
      <div className="pairing-parent-head" data-tone={tone}>
        <span className="pairing-symbol" aria-hidden="true">{symbol}</span>
        <h2>{label}</h2>
      </div>
      {parent.length === 0 && <p className="pairing-muted">{t("pairing.normal")}</p>}
      <ul className="pairing-genes">
        {parent.map((entry, index) => {
          const gene = genes.find((item) => item.id === entry.gene);
          if (!gene) return null;
          const name = geneLabel(gene, language);
          return (
            <li key={entry.gene}>
              <span className="pairing-gene-name">{name}</span>
              <select aria-label={t("pairing.stateFor", { gene: name })} value={entry.state} onChange={(event) => update(index, { state: event.target.value })}>
                {GENE_STATES[gene.inheritance].map((state) => (
                  <option key={state} value={state}>{t(`pairing.states.${state}`, { superForm: geneTwoCopyLabel(gene, language) })}</option>
                ))}
              </select>
              {entry.state === "possible_het" && (
                <select aria-label={t("pairing.chanceFor", { gene: name })} value={entry.chance} onChange={(event) => update(index, { chance: Number(event.target.value) })}>
                  {POSSIBLE_HET_CHANCES.map((chance) => <option key={chance} value={chance}>{Math.round(chance * 100)}%</option>)}
                </select>
              )}
              <button type="button" className="pairing-remove" onClick={() => remove(index)} aria-label={t("pairing.remove", { gene: name })}>✕</button>
            </li>
          );
        })}
      </ul>
      <div className="pairing-add">
        <select aria-label={t("pairing.addGeneTo", { parent: label })} value={pick} onChange={(event) => setPick(event.target.value)}>
          <option value="">{t("pairing.chooseGene")}</option>
          {available.map((gene) => <option key={gene.id} value={gene.id}>{geneOptionLabel(gene, language)}</option>)}
        </select>
        <button type="button" onClick={add} disabled={!pick}>{t("pairing.add")}</button>
      </div>
    </section>
  );
}

function hetText(t, het) {
  const percent = Math.round(het.chance * 100);
  return percent >= 100 ? t("pairing.het", { gene: het.gene }) : t("pairing.possibleHet", { gene: het.gene, percent });
}

export default function PairingCalculatorPage() {
  const { t, i18n } = useTranslation();
  usePageMeta(t("pairing.title"), t("pairing.intro"));
  const [species, setSpecies] = useState(null);
  const [genes, setGenes] = useState(null);
  const [speciesId, setSpeciesId] = useState("");
  const [parentA, setParentA] = useState([]);
  const [parentB, setParentB] = useState([]);
  const [result, setResult] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([getSpecies(), getGenes()])
      .then(([speciesList, geneList]) => { setSpecies(speciesList); setGenes(geneList); })
      .catch((caught) => setError(toErrorState(caught)));
  }, []);

  // Only species with genes in the catalog can be calculated.
  const speciesWithGenes = useMemo(() => {
    if (!species || !genes) return [];
    const ids = new Set(genes.map((gene) => gene.species));
    return species.filter((item) => ids.has(item.id));
  }, [species, genes]);
  const speciesGenes = useMemo(() => (genes || []).filter((gene) => String(gene.species) === speciesId), [genes, speciesId]);

  const chosen = speciesWithGenes.find((item) => String(item.id) === speciesId);
  const parentKind = chosen ? speciesKind(chosen.name) : "snake";

  const chooseSpecies = (value) => {
    setSpeciesId(value);
    setParentA([]);
    setParentB([]);
    setResult(null);
  };
  const calculate = async () => {
    setBusy(true);
    setError(null);
    try {
      const clean = (parent) => parent.map(({ gene, state, chance }) => (state === "possible_het" ? { gene, state, chance } : { gene, state }));
      setResult(await calculatePairing(Number(speciesId), clean(parentA), clean(parentB)));
    } catch (caught) {
      setError(toErrorState(caught));
    } finally {
      setBusy(false);
    }
  };
  // The server names the offspring in the page's language, so a language switch asks again.
  const recalculate = useRef(calculate);
  recalculate.current = calculate;
  const shownLanguage = useRef(i18n.resolvedLanguage);
  useEffect(() => {
    if (shownLanguage.current === i18n.resolvedLanguage) return;
    shownLanguage.current = i18n.resolvedLanguage;
    if (result) recalculate.current();
  }, [i18n.resolvedLanguage, result]);

  return (
    <main className="tool-page pairing-page">
      <div className="tool-page-inner">
        {/* The two parents stand on either side of the picker, and become the species you choose. */}
        <header className="page-hero pairing-hero" data-tone={chosen ? speciesTone(chosen.name) : "moss"}>
          <span className="pairing-hero-parent"><ReptileArt kind={parentKind} /><b aria-hidden="true">♀</b></span>
          <div className="page-hero-text">
            <h1>{t("pairing.title")}</h1>
            <p className="page-hero-lead">{t("pairing.intro")}</p>
            {genes && <SpeciesPicker species={speciesWithGenes} value={speciesId} onChange={chooseSpecies} />}
          </div>
          <span className="pairing-hero-parent"><ReptileArt kind={parentKind} /><b aria-hidden="true">♂</b></span>
        </header>
        {!genes && !error && <p role="status">{t("pairing.loading")}</p>}
        {!genes && error && <EmptyState tone="error" title={errorText(t, error)} />}

        {!speciesId && (
          <ol className="pairing-steps">
            {STEPS.map((step, index) => (
              <li key={step} className="tool-card">
                <span className="pairing-step-number" data-tone="amber" aria-hidden="true">{index + 1}</span>
                <h2>{t(`pairingGuide.${step}.title`)}</h2>
                <p>{t(`pairingGuide.${step}.text`)}</p>
              </li>
            ))}
          </ol>
        )}
        {speciesId && (
          <>
            <div className="pairing-parents">
              <ParentPanel label={t("pairing.parentA")} symbol="♀" tone="clay" genes={speciesGenes} parent={parentA} onChange={(value) => { setParentA(value); setResult(null); }} />
              <ParentPanel label={t("pairing.parentB")} symbol="♂" tone="teal" genes={speciesGenes} parent={parentB} onChange={(value) => { setParentB(value); setResult(null); }} />
            </div>
            <div className="pairing-go">
              <button type="button" className="tool-primary pairing-calculate" onClick={calculate} disabled={busy || (parentA.length === 0 && parentB.length === 0)}>
                {busy ? t("pairing.calculating") : t("pairing.calculate")}
              </button>
              {parentA.length === 0 && parentB.length === 0 && <p className="pairing-muted">{t("pairingGuide.needGene")}</p>}
            </div>
          </>
        )}
        {genes && error && <p className="tool-error" role="alert">{errorText(t, error)}</p>}
        {result && (
          <section className="pairing-results" aria-live="polite">
            <SectionHeading title={t("pairing.results")} />
            <table>
              <thead>
                <tr><th scope="col">{t("pairing.chance")}</th><th scope="col">{t("pairing.offspring")}</th></tr>
              </thead>
              <tbody>
                {result.outcomes.map((outcome) => (
                  <tr key={`${outcome.visual.join("+")}|${outcome.het.map((het) => het.gene).join("+")}`}>
                    <td className="pairing-chance">
                      <strong>{`${(outcome.chance * 100).toFixed(outcome.chance * 100 % 1 ? 1 : 0)}%`}</strong>
                      <small>{outcome.fraction}</small>
                    </td>
                    <td>
                      <span className="pairing-look">{outcome.visual.length ? outcome.visual.join(" ") : t("pairing.normalLook")}</span>
                      {outcome.het.length > 0 && <span className="pairing-hets">{outcome.het.map((het) => hetText(t, het)).join(t("pairing.separator"))}</span>}
                      <span className="pairing-bar" aria-hidden="true"><span style={{ width: `${outcome.chance * 100}%` }} /></span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {result.moreOutcomes > 0 && <p className="pairing-muted">{t("pairing.moreOutcomes", { count: result.moreOutcomes })}</p>}
            {result.lineBred.length > 0 && <p className="pairing-note" data-tone="amber">{t("pairing.lineBred", { genes: result.lineBred.join(t("pairing.separator")) })}</p>}
            {result.notes.map((note) => <p key={note} className="pairing-note" data-tone="amber">{note}</p>)}
            <p className="pairing-muted">{t("pairing.disclaimer")}</p>
          </section>
        )}
        {speciesId && <GeneNameFeedback key={speciesId} genes={speciesGenes} />}
      </div>
    </main>
  );
}
