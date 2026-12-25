import { authFetch } from "./authApi";

// The gene catalog (backend genetics app): [{ id, species, name, nameZh, inheritance, superForm, superFormZh,
// alleleGroup, notes, notesZh, aliases }]. The *Zh fields are blank where there's no settled Chinese name.
// Without a species, every species' genes.
export async function getGenes(speciesId = null) {
  const payload = await authFetch(`/genetics/genes/${speciesId ? `?species=${speciesId}` : ""}`, { method: "GET" });
  return payload.map((gene) => ({
    id: gene.id,
    species: gene.species,
    name: gene.name,
    nameZh: gene.name_zh || "",
    inheritance: gene.inheritance,
    superForm: gene.super_form,
    superFormZh: gene.super_form_zh || "",
    alleleGroup: gene.allele_group,
    notes: gene.notes,
    notesZh: gene.notes_zh || "",
    aliases: gene.aliases || [],
  }));
}

// Offspring odds for two parents. Each parent: [{ gene, state, chance? }]; states are "visual", "het",
// "possible_het" (with chance 0.5 or 0.66), "single" or "super".
export async function calculatePairing(speciesId, parentA, parentB) {
  const result = await authFetch("/genetics/pairing/", {
    method: "POST",
    body: JSON.stringify({ species: speciesId, parent_a: parentA, parent_b: parentB }),
  });
  return {
    outcomes: result.outcomes,
    moreOutcomes: result.more_outcomes || 0,
    lineBred: result.line_bred || [],
    notes: result.notes || [],
  };
}

// The states a parent can have for a gene, by how the gene is inherited.
export const GENE_STATES = {
  recessive: ["visual", "het", "possible_het"],
  incomplete_dominant: ["single", "super"],
  dominant: ["single", "super"],
  line_bred: ["visual"],
};

// A keeper's suggestion for a gene's Chinese name; staff review it in the admin. Signed in only.
export async function suggestGeneName(geneId, suggestedName, note = "") {
  return authFetch(`/genetics/genes/${geneId}/name-suggestions/`, {
    method: "POST",
    body: JSON.stringify({ suggested_name: suggestedName, note }),
  });
}
