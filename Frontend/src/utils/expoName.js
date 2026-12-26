import { intlLocale } from './auctionFormat';

// An expo's name in the reader's language (expos from the API come camelCased or as snake_case).
export function expoName(expo, language) {
  const zh = expo.nameZh ?? expo.name_zh;
  const en = expo.nameEn ?? expo.name_en;
  return (language === 'zh' && zh) || en || zh || '';
}

// "3 Jan" or "3–4 Jan" in the reader's language.
export function expoDates(expo, language) {
  const start = expo.startsOn ?? expo.starts_on;
  const end = expo.endsOn ?? expo.ends_on ?? start;
  const format = new Intl.DateTimeFormat(intlLocale(language), { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const from = new Date(`${start}T00:00:00Z`);
  const to = new Date(`${end}T00:00:00Z`);
  return start === end ? format.format(from) : format.formatRange(from, to);
}
