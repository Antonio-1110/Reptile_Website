import React from 'react';
import { useTranslation } from 'react-i18next';
import './ListingCard.css';
import { getLocationLabel } from '../../constants/locations';
import { getSexKey, listingPagePath, sellerPagePath } from '../../api/listingsApi';
import FavoriteButton from './FavoriteButton';
import { Link } from 'react-router';
import { SpeciesTile } from '../art/ReptileArt';
import { ToolboxIcon } from '../ui/Icons';
import { formatMoney } from '../../utils/auctionFormat';
import useGeneNames from '../../hooks/useGeneNames';

// Draws a live animal or (animal.kind === "equipment") a piece of equipment.
export default function ListingCard({ animal }) {
  const { t, i18n } = useTranslation();
  const geneText = useGeneNames();
  const locationName = getLocationLabel(t, animal.location);
  const isEquipment = animal.kind === 'equipment';
  const detailHref = listingPagePath(animal.id, isEquipment ? 'equipment' : 'live_animal');
  const badges = isEquipment ? [t(`createListing.equipment.types.${animal.equipmentCategory}`)] : animal.genes.map(geneText);
  // The sex in plain words: keepers' shorthand (1.0 / 0.1 / 0.0.1) confused buyers.
  const sexKey = isEquipment ? null : getSexKey(animal.sex);
  // A rehoming is a free adoption: it reads "Free" instead of NT$0, and "Adopted" once it's gone.
  const statusLabel = animal.isRehoming && animal.status === 'sold' ? t('rehoming.adopted') : t(`listingStatus.${animal.status}`);
  // A clutch listing: its price is the cheapest animal still for sale, and the count replaces the sex.
  const clutch = isEquipment ? null : animal.clutchSummary;
  const price = formatMoney(animal.price, 'TWD', i18n.resolvedLanguage);
  const sexText = clutch
    ? t('clutch.available', { available: clutch.available, count: clutch.count })
    : isEquipment ? t(`createListing.equipment.conditions.${animal.condition}`) : t(`createListing.sex.${sexKey}`);

  return (
    // Not a link itself: the seller link inside would be an <a> within an <a>, which is invalid HTML.
    // The title link stretches over the whole card instead (see .card-title-link::after).
    <article className="card-container">
      <div className="card-media">
        {animal.image ? (
          <img
            // The card-sized copy when there is one (photos uploaded here); the listing page shows the original.
            src={animal.thumbnail || animal.image}
            alt={animal.title}
            className="card-image"
            loading="lazy"
            decoding="async"
          />
        ) : (
          isEquipment
            ? <div className="card-image card-image--empty" aria-hidden="true"><ToolboxIcon /></div>
            : <SpeciesTile name={animal.species} className="card-image" />
        )}
        {animal.status && animal.status !== 'available' && (
          <span className={`card-status card-status--${animal.status}`}>{statusLabel}</span>
        )}
        <FavoriteButton
          listingId={animal.id}
          category={isEquipment ? 'equipment' : 'live_animal'}
          initial={animal.isFavorite}
          className="card-favorite"
        />
      </div>

      <div className="card-content">
        <h3 className="card-title">
          <Link to={detailHref} className="card-title-link">{animal.title}</Link>
        </h3>

        {/* Genes for animals, the type for equipment */}
        <div className="card-genes" title={badges.join(' / ') || undefined}>
          {badges.map((gene, idx) => (
            <span key={idx} className="card-gene-badge">
              {gene}
            </span>
          ))}
        </div>

        <div className="card-footer">
          {animal.isRehoming
            ? <span className="card-price card-price--free" title={t('rehoming.free')}>{t('rehoming.freeShort')}</span>
            : <span className="card-price">{clutch && animal.price != null ? t('clutch.fromPrice', { price }) : price}</span>}
        </div>

        {animal.priceWas && !clutch && !animal.isRehoming && (
          <p className="card-price-drop">{t('priceDrop.cardBadge', { price: formatMoney(animal.priceWas, 'TWD', i18n.resolvedLanguage) })}</p>
        )}
        {animal.sellerAway && <p className="card-away">{t('awayMode.cardBadge')}</p>}
        {/* Where and what (sex, condition or clutch count) share a row under the price, so the price
            sits at the same height on every card in a row however long it is. */}
        <p className="card-meta">
          <span className="card-location">{locationName}</span>
          <span className="card-sex">{sexText}</span>
        </p>

        {/* The seller's name on its own; a "Seller" label in front of it repeated on every card. */}
        <div className="card-seller-row">
          <Link to={sellerPagePath(animal.sellerId)} aria-label={t('listingCard.sellerLink', { name: animal.sellerTag || animal.seller })}>
            {animal.sellerTag || animal.seller}
          </Link>
        </div>
      </div>
    </article>
  );
}