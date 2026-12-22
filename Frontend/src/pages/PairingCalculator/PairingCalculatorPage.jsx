import "./PairingCalculatorPage.css";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { calculatePairing, GENE_STATES, getGenes } from "../../api/geneticsApi";
import { getSpecies } from "../../api/listingsApi";
import { getSpeciesLabel } from "../../constants/species";
import usePageMeta from "../../hooks/usePageMeta";
import { toErrorState, errorText } from "../../utils/errorState";

const POSSIBLE_HET_CHANCES = [0.5, 0.66];

function ParentPanel({ label, genes, parent, onChange }) {
  const { t } = useTranslation();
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
    <section className="pairing-parent" aria-label={label}>
      <h2>{label}</h2>
      {parent.length === 0 && <p className="pairing-muted">{t("pairing.normal")}</p>}
      <ul className="pairing-genes">
        {parent.map((entry, index) => {
          const gene = genes.find((item) => item.id === entry.gene);
          if (!gene) return null;
          return (
            <li key={entry.gene}>
              <span className="pairing-gene-name">{gene.name}</span>
              <select aria-label={t("pairing.stateFor", { gene: gene.name })} value={entry.state} onChange={(event) => update(index, { state: event.target.value })}>
                {GENE_STATES[gene.inheritance].map((state) => (
                  <option key={state} value={state}>{t(`pairing.states.${state}`, { superForm: gene.superForm || `Super ${gene.name}` })}</option>
                ))}
              </select>
              {entry.state === "possible_het" && (
                <select aria-label={t("pairing.chanceFor", { gene: gene.name })} value={entry.chance} onChange={(event) => update(index, { chance: Number(event.target.value) })}>
                  {POSSIBLE_HET_CHANCES.map((chance) => <option key={chance} value={chance}>{Math.round(chance * 100)}%</option>)}
                </select>
              )}
              <button type="button" className="pairing-remove" onClick={() => remove(index)} aria-label={t("pairing.remove", { gene: gene.name })}>✕</button>
            </li>
          );
        })}
      </ul>
      <div className="pairing-add">
        <select aria-label={t("pairing.addGeneTo", { parent: label })} value={pick} onChange={(event) => setPick(event.target.value)}>
          <option value="">{t("pairing.chooseGene")}</option>
          {available.map((gene) => <option key={gene.id} value={gene.id}>{gene.name}</option>)}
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
  const { t } = useTranslation();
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

  return (
    <main className="pairing-page">
      <h1>{t("pairing.title")}</h1>
      <p className="pairing-intro">{t("pairing.intro")}</p>
      {!genes && !error && <p role="status">{t("pairing.loading")}</p>}
      {genes && (
        <>
          <label className="pairing-species">
            <span>{t("pairing.species")}</span>
            <select value={speciesId} onChange={(event) => chooseSpecies(event.target.value)}>
              <option value="">{t("pairing.chooseSpecies")}</option>
              {speciesWithGenes.map((item) => <option key={item.id} value={item.id}>{getSpeciesLabel(t, item.name)}</option>)}
            </select>
          </label>
          {speciesId && (
            <>
              <div className="pairing-parents">
                <ParentPanel label={t("pairing.parentA")} genes={speciesGenes} parent={parentA} onChange={(value) => { setParentA(value); setResult(null); }} />
                <ParentPanel label={t("pairing.parentB")} genes={speciesGenes} parent={parentB} onChange={(value) => { setParentB(value); setResult(null); }} />
              </div>
              <button type="button" className="pairing-calculate" onClick={calculate} disabled={busy || (parentA.length === 0 && parentB.length === 0)}>
                {busy ? t("pairing.calculating") : t("pairing.calculate")}
              </button>
            </>
          )}
        </>
      )}
      {error && <p className="pairing-error" role="alert">{errorText(t, error)}</p>}
      {result && (
        <section className="pairing-results" aria-live="polite">
          <h2>{t("pairing.results")}</h2>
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
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {result.moreOutcomes > 0 && <p className="pairing-muted">{t("pairing.moreOutcomes", { count: result.moreOutcomes })}</p>}
          {result.lineBred.length > 0 && <p className="pairing-note">{t("pairing.lineBred", { genes: result.lineBred.join(t("pairing.separator")) })}</p>}
          {result.notes.map((note) => <p key={note} className="pairing-note">{note}</p>)}
          <p className="pairing-muted">{t("pairing.disclaimer")}</p>
        </section>
      )}
    </main>
  );
}
