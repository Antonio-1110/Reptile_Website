// "Check a pairing" on the keeper's list of animals: how closely two animals are related.
export default {
  title: "Check a pairing",
  hint: "See how closely two of your animals are related before you pair them, from the parents on their passports.",
  sire: "Male",
  dam: "Female",
  choose: "Choose an animal",
  pickBoth: "Choose a male and a female.",
  check: "Check",
  checking: "Checking…",
  coefficient: "{{percent}}% inbreeding in their young",
  shared: "Shared ancestors:",
  listSeparator: ", ",
  hidden_one: "and {{count}} on a private passport",
  hidden_other: "and {{count}} on private passports",
  basis: "Based only on the parents recorded on Reptilian. Animals with unrecorded parents may be more related than this shows.",
  levels: {
    too_close: "Too closely related",
    close: "Closely related",
    some: "Distantly related",
    ok: "No shared ancestors found",
  },
  relations: {
    parent: "Parent and offspring",
    full_siblings: "Full siblings",
    half_siblings: "Half siblings",
  },
  advice: {
    too_close: "Pairing these raises the risk of weak or deformed young. Pick another partner.",
    close: "Like half siblings. Most breeders avoid this unless they're fixing a trait on purpose.",
    some: "Like cousins. Usually fine once, but keep track of the line.",
    ok: "Nothing in their recorded family links them.",
  },
};
