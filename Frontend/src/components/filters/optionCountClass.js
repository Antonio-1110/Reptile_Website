// The class an option gets when picking it would show nothing (it stays clickable).
export function emptyOptionClass(count, selected) {
  return count === 0 && !selected ? " is-empty" : "";
}
