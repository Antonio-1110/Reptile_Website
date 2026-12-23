// Protected and banned species (backend post/protected.py): the permit number some species need, and
// what sellers, buyers and staff see about it.
export default {
  editorNotice: "{{name}} can only be sold with a permit. Your listing goes on the marketplace once we've checked the permit number.",
  basis: "({{note}})",
  permitLabel: "Permit or approval number",
  permitPlaceholder: "e.g. 府農林字第1130001234號",
  createdPending: "We'll check the permit number first. Your listing goes on the marketplace once it's checked, and you'll get an alert.",
  status: {
    needed: "This species now needs a permit to be sold. Add the permit number to put the listing back on the marketplace.",
    pending: "We're checking the permit number. The listing goes on the marketplace once it's checked.",
    rejected: "We couldn't accept the permit number, so the listing is off the marketplace. Check it and save it again.",
  },
  badge: {
    needed: "Permit needed",
    pending: "Permit being checked",
    rejected: "Permit not accepted",
  },
  checkedBadge: "Permit checked by Reptilian.",
  citesNote: "This species is on CITES Appendix {{appendix}}: bringing it into or out of Taiwan needs CITES papers. Ask the seller for the breeding or import records.",
  staff: {
    section: "Permits",
    queue: "Permits to check",
    intro: "Listings of species that need a permit. Check the number with the office that issued it, then publish the listing or turn it down with a reason the seller will see.",
    empty: "No permits waiting.",
    number: "Permit number: {{number}}",
    approve: "Permit checked: publish",
    reject: "Turn down",
  },
};
