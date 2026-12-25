// Chinese names for morphs (genes): the catalog's English names, with the names Taiwanese keepers
// use. Listings store genes as the seller typed them, so badges are translated name by name and
// anything the catalog doesn't know ("het", "66%", a breeder's line name) is left as written.

export const isChinese = (language) => String(language || "").toLowerCase().startsWith("zh");

// { lowercased English name: Chinese name } from the gene catalog: names and two-copy names.
export function buildGeneNameMap(genes) {
  const map = new Map();
  for (const gene of genes || []) {
    if (gene.nameZh && !map.has(gene.name.toLowerCase())) map.set(gene.name.toLowerCase(), gene.nameZh);
    if (gene.superForm && gene.superFormZh && !map.has(gene.superForm.toLowerCase())) {
      map.set(gene.superForm.toLowerCase(), gene.superFormZh);
    }
  }
  return map;
}

const escape = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Replaces every catalog name in `text` with its Chinese name: "66% het Pied" -> "66% het 派".
// Longer names first, so "Tremper Albino" isn't read as "Tremper" + "Albino".
export function translateGeneText(text, map) {
  if (!text || !map || map.size === 0) return text;
  const names = [...map.keys()].sort((a, b) => b.length - a.length).map(escape);
  const pattern = new RegExp(`(^|[^A-Za-z])(${names.join("|")})(?![A-Za-z])`, "gi");
  return text.replace(pattern, (_match, before, name) => `${before}${map.get(name.toLowerCase())}`);
}

// A gene's name in the UI language (the English name where there is no Chinese one).
export function geneLabel(gene, language) {
  return isChinese(language) && gene.nameZh ? gene.nameZh : gene.name;
}

// For pickers: both names on the Chinese site, so keepers who know the English name still find it.
export function geneOptionLabel(gene, language) {
  return isChinese(language) && gene.nameZh ? `${gene.nameZh}（${gene.name}）` : gene.name;
}

// What two copies of the gene are called, in the UI language.
export function geneTwoCopyLabel(gene, language) {
  if (isChinese(language)) {
    if (gene.superFormZh) return gene.superFormZh;
    if (!gene.superForm && gene.nameZh) return `超級${gene.nameZh}`;
  }
  return gene.superForm || `Super ${gene.name}`;
}
