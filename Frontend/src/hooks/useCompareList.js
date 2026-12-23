import { useEffect, useState } from "react";
import { readCompareList, subscribeCompare } from "../utils/compareList";

// The compare list (utils/compareList.js), kept current as it changes.
export default function useCompareList() {
  const [ids, setIds] = useState(readCompareList);
  useEffect(() => subscribeCompare(setIds), []);
  return ids;
}
