import { SpeciesTile } from '../../components/art/ReptileArt';

// The listing's photo, or a drawing picked from its title when there is none (deal and order data carry
// no species).
export default function ListingMedia({ image, title, className = '' }) {
  return image
    ? <img src={image} alt="" loading="lazy" className={`deals-media ${className}`.trim()} />
    : <SpeciesTile name={title} className={`deals-media ${className}`.trim()} />;
}
