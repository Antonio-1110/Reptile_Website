// Which drawing and colour stand for a species when there's no photo. Species names come from the
// backend in English or Chinese (post.Species.name), so both are matched; anything else is a gecko.
const KINDS = [
  ['turtle', /turtle|tortoise|terrapin|龜|蛋/i],
  ['chameleon', /chameleon|變色龍/i],
  ['snake', /python|boa|snake|viper|habu|anaconda|蛇|蟒|蚺/i],
  ['lizard', /dragon|skink|tegu|monitor|uromastyx|iguana|japalure|crocodile|lizard|蜥|鱷/i],
];

export const TONES = ['moss', 'amber', 'clay', 'teal', 'plum'];

export function speciesKind(name) {
  return KINDS.find(([, pattern]) => pattern.test(name || ''))?.[0] ?? 'gecko';
}

// The same species always gets the same colour, so a page of cards reads as varied, not random.
export function speciesTone(name) {
  const text = name || '';
  let hash = 7;
  for (let index = 0; index < text.length; index += 1) hash = (hash * 31 + text.charCodeAt(index)) >>> 0;
  return TONES[hash % TONES.length];
}
