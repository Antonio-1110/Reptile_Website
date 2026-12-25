import { useState } from 'react';
import { Link } from 'react-router';
import { useTranslation } from 'react-i18next';
import './ClutchAnimals.css';
import { getSexKey, updateClutchAnimalStatus } from '../../../api/listingsApi';
import useGeneNames from '../../../hooks/useGeneNames';
import { formatMoney } from '../../../utils/auctionFormat';

const STATUS_OPTIONS = ['available', 'reserved', 'sold'];

// The animals of a clutch listing. Buyers see each one's sex, morph, price and status; the seller can
// change an animal's status right here (the listing's price and status follow on the server).
export default function ClutchAnimals({ listing, onListingChange, className = '' }) {
  const { t, i18n } = useTranslation();
  const geneText = useGeneNames();
  const [savingId, setSavingId] = useState(null);
  const [message, setMessage] = useState(null);
  const animals = listing.clutch;

  const changeStatus = async (animal, status) => {
    setSavingId(animal.id);
    setMessage(null);
    try {
      const updated = await updateClutchAnimalStatus(listing.id, animals, animal.id, status);
      onListingChange(updated);
      setMessage({ tone: 'success', text: t('clutch.statusSaved') });
    } catch (error) {
      setMessage({ tone: 'error', text: error.message || t('clutch.statusError') });
    } finally {
      setSavingId(null);
    }
  };

  return (
    <section className={`clutch-animals ${className}`}>
      <h2>{t('clutch.sectionTitle')}</h2>
      <p className="clutch-animals-hint">{listing.isOwn ? t('clutch.ownerHint') : t('clutch.askAbout')}</p>
      <table className="clutch-animals-table">
        <thead>
          <tr>
            <th scope="col">{t('clutch.tableLabel')}</th>
            <th scope="col">{t('clutch.tableSex')}</th>
            <th scope="col">{t('clutch.tableMorph')}</th>
            <th scope="col">{t('clutch.tablePrice')}</th>
            <th scope="col">{t('clutch.tableStatus')}</th>
          </tr>
        </thead>
        <tbody>
          {animals.map((animal, index) => {
            const name = animal.label || t('clutch.unnamed', { number: index + 1 });
            return (
              <tr key={animal.id} className={`clutch-animal clutch-animal--${animal.status}`}>
                <th scope="row" data-label={t('clutch.tableLabel')}>
                  {name}
                  {animal.passport && (
                    <Link className="clutch-animal-passport" to={`/passports/${animal.passport}`} aria-label={t('passports.clutchPassportFor', { name })}>
                      {t('passports.clutchPassport')}
                    </Link>
                  )}
                </th>
                <td data-label={t('clutch.tableSex')}>{t(`createListing.sex.${getSexKey(animal.sex)}`)}</td>
                <td data-label={t('clutch.tableMorph')}>
                  {animal.genes.length
                    ? <span className="clutch-animal-genes">{animal.genes.map((gene) => <span key={gene} className="listing-detail-gene">{geneText(gene)}</span>)}</span>
                    : t('listingDetail.notProvided')}
                </td>
                <td data-label={t('clutch.tablePrice')}>
                  {animal.price != null ? formatMoney(animal.price, 'TWD', i18n.resolvedLanguage) : t('clutch.noPrice')}
                </td>
                <td data-label={t('clutch.tableStatus')}>
                  {listing.isOwn ? (
                    <select
                      value={animal.status}
                      disabled={savingId !== null}
                      aria-label={t('clutch.statusFor', { name })}
                      onChange={(event) => changeStatus(animal, event.target.value)}
                      className="clutch-animal-status-select"
                    >
                      {STATUS_OPTIONS.map((status) => <option key={status} value={status}>{t(`listingStatus.${status}`)}</option>)}
                    </select>
                  ) : (
                    <span
                      className={`clutch-animal-status clutch-animal-status--${animal.status}`}
                      data-tone={{ available: 'moss', reserved: 'amber', sold: 'clay' }[animal.status]}
                    >{t(`listingStatus.${animal.status}`)}</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <div role="status">
        {message?.tone === 'success' && <p className="clutch-animals-message">{message.text}</p>}
      </div>
      {message?.tone === 'error' && <p role="alert" className="clutch-animals-message clutch-animals-message--error">{message.text}</p>}
    </section>
  );
}
