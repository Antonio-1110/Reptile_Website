import "./BreedingAnimalCard.css";
import { useTranslation } from "react-i18next";

const SEX_MARK = { male: "♂", female: "♀" };

// One of a breeder's breeding animals on their shop page: photo, name, sex, species, morph and a note.
export default function BreedingAnimalCard({ animal }) {
  const { t } = useTranslation();
  return (
    <li className="breeding-animal">
      {animal.photoUrl ? (
        <img className="breeding-animal-photo" src={animal.photoUrl} alt={animal.name} loading="lazy" />
      ) : (
        <div className="breeding-animal-photo breeding-animal-photo--empty" aria-hidden="true">{animal.name.slice(0, 1).toUpperCase()}</div>
      )}
      <div className="breeding-animal-body">
        <h3 className="breeding-animal-name">
          {animal.name}
          {SEX_MARK[animal.sex] && (
            <>
              <span className={`breeding-animal-sex breeding-animal-sex--${animal.sex}`} aria-hidden="true"> {SEX_MARK[animal.sex]}</span>
              <span className="breeding-animal-sr">{t(`shop.sex.${animal.sex}`)}</span>
            </>
          )}
        </h3>
        {/* The ♂/♀ mark says the sex; only "unknown" is spelled out. */}
        {(animal.species || animal.morph || !SEX_MARK[animal.sex]) && (
          <p className="breeding-animal-meta">
            {[animal.species, animal.morph, !SEX_MARK[animal.sex] && t("shop.sex.unknown")].filter(Boolean).join(" · ")}
          </p>
        )}
        {animal.note && <p className="breeding-animal-note">{animal.note}</p>}
      </div>
    </li>
  );
}
