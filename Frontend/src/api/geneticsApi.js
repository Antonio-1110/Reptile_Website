import { authFetch } from "./authApi";

// The gene catalog (backend genetics app): [{ id, species, name, inheritance, superForm, alleleGroup, notes, aliases }].
// Without a species, every species' genes.
export async function getGenes(speciesId = null) {
  const payload = await authFetch(`/genetics/genes/${speciesId ? `?species=${speciesId}` : ""}`, { method: "GET" });
  return payload.map((gene) => ({
    id: gene.id,
    species: gene.species,
    name: gene.name,
    inheritance: gene.inheritance,
    superForm: gene.super_form,
    alleleGroup: gene.allele_group,
    notes: gene.notes,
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
