import { useTranslation } from 'react-i18next';

// Keys of Account.contact_details() on the backend, in display order.
const CONTACT_FIELDS = ['username', 'name', 'email', 'phone', 'line', 'instagram', 'facebook'];

// The other person's contact details, shown only once both sides agreed to swap them.
export default function ContactFacts({ contact }) {
  const { t } = useTranslation();
  if (!contact) return null;
  return (
    <dl className="tool-facts">
      {CONTACT_FIELDS.filter((field) => contact[field]).map((field) => (
        <div key={field}><dt>{t(`listingDetail.contactFields.${field}`)}</dt><dd>{contact[field]}</dd></div>
      ))}
    </dl>
  );
}
