import { useCallback, useEffect, useSyncExternalStore } from "react";
import { useTranslation } from "react-i18next";
import { getGenes } from "../api/geneticsApi";
import { buildGeneNameMap, isChinese, translateGeneText } from "../utils/geneNames";

// The gene catalog's Chinese names, fetched once per page load and only on the Chinese site
// (English needs nothing). Until it arrives, names show as typed.
let names = null;
let loaded = false;
let loading = null;
const listeners = new Set();

function publish(value) {
  names = value;
  listeners.forEach((listener) => listener());
}

function load() {
  if (loaded || loading) return;
  loading = getGenes()
    // Names learned from suggestions meanwhile are kept; the catalog's win where both exist.
    .then((genes) => publish(new Map([...(names || []), ...buildGeneNameMap(genes)])))
    .catch(() => publish(names || new Map()))
    .finally(() => { loaded = true; loading = null; });
}

function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Names learned elsewhere (search suggestions carry their Chinese name), so a tag doesn't wait for
// the catalog.
export function rememberGeneName(name, nameZh) {
  if (!name || !nameZh) return;
  const key = name.toLowerCase();
  if (names?.get(key) === nameZh) return;
  publish(new Map(names || []).set(key, nameZh));
}

// Tests reset the cache; null makes the next Chinese render fetch it.
export function setGeneNames(map) {
  loading = null;
  loaded = map !== null;
  publish(map);
}

// `geneText("66% het Pied")` -> "66% het 派" on the Chinese site; unchanged in English.
export default function useGeneNames() {
  const { i18n } = useTranslation();
  const chinese = isChinese(i18n.resolvedLanguage);
  const map = useSyncExternalStore(subscribe, () => names);
  useEffect(() => { if (chinese) load(); }, [chinese]);
  return useCallback((text) => (chinese ? translateGeneText(text, map) : text), [chinese, map]);
}
