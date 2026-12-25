import { describe, expect, it } from "vitest";
import { buildGeneNameMap, geneLabel, geneOptionLabel, geneTwoCopyLabel, translateGeneText } from "./geneNames";

const genes = [
  { name: "Pastel", nameZh: "粉彩", superForm: "Super Pastel", superFormZh: "超級粉彩" },
  { name: "Pied", nameZh: "派", superForm: "", superFormZh: "" },
  { name: "Albino", nameZh: "白化", superForm: "", superFormZh: "" },
  { name: "Tremper Albino", nameZh: "川普白化", superForm: "", superFormZh: "" },
  { name: "GHI", nameZh: "", superForm: "Super GHI", superFormZh: "" },
  { name: "Enchi", nameZh: "恩奇", superForm: "", superFormZh: "" },
];
const map = buildGeneNameMap(genes);

describe("translateGeneText", () => {
  it("replaces catalog names and keeps the seller's other words", () => {
    expect(translateGeneText("66% het Pied", map)).toBe("66% het 派");
    expect(translateGeneText("pastel", map)).toBe("粉彩");
    expect(translateGeneText("Super Pastel", map)).toBe("超級粉彩");
  });

  it("reads the longest name first", () => {
    expect(translateGeneText("Tremper Albino", map)).toBe("川普白化");
    expect(translateGeneText("Albino", map)).toBe("白化");
  });

  it("leaves names without a Chinese one, and parts of other words, alone", () => {
    expect(translateGeneText("GHI", map)).toBe("GHI");
    expect(translateGeneText("Piedmont line", map)).toBe("Piedmont line");
  });
});

describe("gene labels", () => {
  it("show the Chinese name on the Chinese site and the English one otherwise", () => {
    expect(geneLabel(genes[0], "zh")).toBe("粉彩");
    expect(geneLabel(genes[0], "en")).toBe("Pastel");
    expect(geneLabel(genes[4], "zh")).toBe("GHI");
    expect(geneOptionLabel(genes[0], "zh")).toBe("粉彩（Pastel）");
    expect(geneOptionLabel(genes[0], "en")).toBe("Pastel");
  });

  it("name two copies in the UI language", () => {
    expect(geneTwoCopyLabel(genes[0], "zh")).toBe("超級粉彩");
    expect(geneTwoCopyLabel(genes[5], "zh")).toBe("超級恩奇");
    expect(geneTwoCopyLabel(genes[4], "zh")).toBe("Super GHI");
    expect(geneTwoCopyLabel(genes[5], "en")).toBe("Super Enchi");
  });
});
