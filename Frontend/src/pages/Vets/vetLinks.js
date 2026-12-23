// The clinic's Chinese name plus its address finds the right place even when the address alone
// would match a building with several businesses in it.
export function mapUrl(clinic) {
  const query = [clinic.name_zh, clinic.address].filter(Boolean).join(' ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export const telHref = (phone) => `tel:${phone.replace(/[^\d+]/g, '')}`;
