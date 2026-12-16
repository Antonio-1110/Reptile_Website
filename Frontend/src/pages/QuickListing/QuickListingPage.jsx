import "./QuickListingPage.css";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import { createListing, deleteListing, getCurrentProfile, getSpecies, listingPagePath, saveListingPhotos } from "../../api/listingsApi";
import { LOCATION_KEYS } from "../../constants/locations";
import { getSpeciesLabel } from "../../constants/species";
import { LISTING_LIMITS } from "../../constants/listingLimits";
import BackLink from "../../components/ui/BackLink";
import ShareToLineButton from "../../components/listings/ShareToLineButton";
import DuplicateNotice from "../../components/listings/DuplicateNotice";
import { MAX_IMAGE_SIZE_BYTES } from "../ListingEditor/components/MediaUploader";
import { shrinkPhoto } from "../../utils/shrinkPhoto";
import { errorText, toErrorState } from "../../utils/errorState";
import { buildQuickTitle, loadQuickDefaults, resolveSpecies, saveQuickDefaults, toListingForm } from "./quickListing";

const SEXES = ["male", "female", "unsexed"];
const LIFE_STAGES = ["hatchling", "juvenile", "subAdult", "adult"];
const SHIPPING = ["localPickup", "shipping"];
// One-tap species chips: the most-listed kinds in Taiwan's hobby, shown when they're in the catalog.
const POPULAR_SPECIES = ["Leopard Geckos", "Ball Pythons", "Crested Geckos", "Corn Snakes", "Bearded Dragons", "Western Hognose Snakes"];

function emptyForm() {
  const { location, shippingMethods } = loadQuickDefaults();
  return { species: "", sex: "unsexed", lifeStage: "juvenile", genetics: "", price: "", title: "", notes: "", location, shippingMethods, legalAgreed: false };
}

// Photo-first listing: pick photos (the phone offers its camera), tap a species, sex and price, post.
// Place and delivery are remembered from the last listing. Everything else can be added afterwards in
// the full editor. Live animals only; equipment goes through the full form.
export default function QuickListingPage() {
  const { t } = useTranslation();
  const [photos, setPhotos] = useState([]); // { id, file, previewUrl }
  const [form, setForm] = useState(emptyForm);
  const [speciesList, setSpeciesList] = useState(null);
  const [quota, setQuota] = useState(null);
  const [quotaError, setQuotaError] = useState(null);
  const [preparing, setPreparing] = useState(false);
  const [photoError, setPhotoError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState("");
  const [created, setCreated] = useState(null);
  // A repost of one of the seller's listings, stopped by the server: { message, duplicateOf }.
  const [duplicate, setDuplicate] = useState(null);
  // A listing already created whose photos were then stopped as a repost; confirming reuses it.
  const [pending, setPending] = useState(null);
  const photosRef = useRef(photos);
  const nextId = useRef(0);
  photosRef.current = photos;

  useEffect(() => () => photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.previewUrl)), []);
  useEffect(() => {
    getSpecies().then(setSpeciesList).catch(() => setSpeciesList(null));
    getCurrentProfile().then(setQuota).catch((error) => setQuotaError(toErrorState(error, "createListing.errors.signInToPublish")));
  }, []);

  const maxPhotos = quota?.max_images_per_post ?? 3;
  const outOfListings = quota && quota.remaining_post_count <= 0;
  const update = (name, value) => setForm((current) => ({ ...current, [name]: value }));
  const toggleShipping = (method) => setForm((current) => ({
    ...current,
    shippingMethods: current.shippingMethods.includes(method)
      ? current.shippingMethods.filter((item) => item !== method)
      : [...current.shippingMethods, method],
  }));

  const addPhotos = async (event) => {
    const chosen = Array.from(event.target.files || []).filter((file) => file.type.startsWith("image/"));
    event.target.value = "";
    if (!chosen.length) return;
    const room = maxPhotos - photosRef.current.length;
    setPreparing(true);
    const shrunk = await Promise.all(chosen.slice(0, Math.max(room, 0)).map((file) => shrinkPhoto(file)));
    setPreparing(false);
    const fitting = shrunk.filter((file) => file.size <= MAX_IMAGE_SIZE_BYTES);
    setPhotoError(chosen.length > room || fitting.length < shrunk.length
      ? t("createListing.media.validation", { count: maxPhotos, size: "5 MB" })
      : "");
    setPhotos((current) => [...current, ...fitting.map((file) => {
      nextId.current += 1;
      return { id: nextId.current, file, previewUrl: URL.createObjectURL(file) };
    })]);
  };

  const removePhoto = (id) => setPhotos((current) => current.filter((photo) => {
    if (photo.id === id) URL.revokeObjectURL(photo.previewUrl);
    return photo.id !== id;
  }));

  const makeCover = (id) => setPhotos((current) => [...current.filter((photo) => photo.id === id), ...current.filter((photo) => photo.id !== id)]);

  const species = resolveSpecies(t, speciesList, form.species);
  const suggestedTitle = buildQuickTitle(t, { speciesName: species ? species.name : form.species.trim(), sex: form.sex, genetics: form.genetics });
  const popular = (speciesList || []).filter((item) => POPULAR_SPECIES.includes(item.name));
  const canSubmit = photos.length > 0 && form.species.trim() && form.price !== "" && form.location && form.legalAgreed && !submitting && !preparing && !outOfListings;

  // `confirm`: the seller said this isn't a repost, after the server said it looked like one.
  const submit = async (confirm) => {
    setSubmitting(true);
    setSubmitError("");
    setDuplicate(null);
    try {
      const listing = pending || await createListing({ ...toListingForm(t, form, speciesList), confirmNotDuplicate: confirm });
      let uploadError = null;
      try {
        await saveListingPhotos(listing.id, "live_animal", photos.map((photo) => ({ file: photo.file })), { confirmNotDuplicate: confirm });
      } catch (error) {
        if (error.duplicateOf) {
          setPending(listing);
          setDuplicate({ message: error.message, duplicateOf: error.duplicateOf });
          return;
        }
        uploadError = error.message;
      }
      saveQuickDefaults(form);
      setPending(null);
      setCreated({ id: listing.id, title: listing.title, uploadError, speciesReview: listing.species_review, price: form.price, location: form.location });
      window.scrollTo(0, 0);
    } catch (error) {
      if (error.duplicateOf) {
        setDuplicate({ message: error.message, duplicateOf: error.duplicateOf });
        return;
      }
      const fieldMessages = Object.values(error.fields || {});
      setSubmitError(fieldMessages.length ? fieldMessages.join(" ") : (error.message || t("createListing.errors.publish")));
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmit = (event) => {
    event.preventDefault();
    if (canSubmit) submit(false);
  };

  // The photos were stopped after the listing was saved: remove that photo-less listing.
  const discardPending = async () => {
    setSubmitting(true);
    try {
      await deleteListing(pending.id, "live_animal");
      setPending(null);
      setDuplicate(null);
    } catch (error) {
      setSubmitError(error.message || t("createListing.errors.publish"));
    } finally {
      setSubmitting(false);
    }
  };

  const startAnother = () => {
    photos.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
    setPhotos([]);
    setForm(emptyForm());
    setCreated(null);
    getCurrentProfile().then(setQuota).catch(() => {});
  };

  if (created) {
    return (
      <main className="quick-listing-page">
        <section className="quick-listing-card quick-listing-done" role="status">
          <h1>{created.speciesReview ? t("speciesReview.createdHeading") : t("quickListing.doneHeading")}</h1>
          <p>
            {created.speciesReview
              ? t("speciesReview.createdPending", { name: created.speciesReview.name })
              : t("createListing.created.body", { title: created.title })}
          </p>
          {created.uploadError && <p className="quick-listing-error">{t("createListing.errors.photos", { reason: created.uploadError })}</p>}
          {!created.speciesReview && (
            <>
              <p className="quick-listing-hint">{t("quickListing.shareHint")}</p>
              <ShareToLineButton listing={{ id: created.id, category: "live_animal", title: created.title, price: created.price, location: created.location }} />
            </>
          )}
          <div className="quick-listing-done-actions">
            <Link className="quick-listing-primary" to={listingPagePath(created.id, "live_animal")}>{t("createListing.created.view")}</Link>
            <Link to={`/postinput?edit=${created.id}&category=live_animal`}>{t("quickListing.addDetails")}</Link>
            <button type="button" onClick={startAnother}>{t("quickListing.another")}</button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="quick-listing-page">
      <form className="quick-listing-card" onSubmit={handleSubmit}>
        <BackLink to="/marketplace">{t("navigation.backToMarketplace")}</BackLink>
        <h1 className="quick-listing-title">{t("quickListing.heading")}</h1>
        <p className="quick-listing-subtitle">{t("quickListing.subtitle")}</p>
        {quotaError && <p role="alert" className="quick-listing-error">{errorText(t, quotaError)}</p>}
        {outOfListings && <p role="alert" className="quick-listing-error">{t("createListing.quotaReached")}</p>}

        <section aria-labelledby="quick-photos-heading" className="quick-listing-step">
          <h2 id="quick-photos-heading"><span className="quick-listing-step-number">1</span>{t("quickListing.photosHeading")}</h2>
          <div className="quick-listing-photos">
            {photos.map((photo, index) => (
              <figure key={photo.id} className={`quick-listing-photo${index === 0 ? " is-cover" : ""}`}>
                <img src={photo.previewUrl} alt={t("quickListing.photoAlt", { number: index + 1 })} />
                {index === 0
                  ? <figcaption>{t("quickListing.cover")}</figcaption>
                  : <button type="button" className="quick-listing-photo-cover" onClick={() => makeCover(photo.id)}>{t("quickListing.makeCover")}</button>}
                <button type="button" className="quick-listing-photo-remove" onClick={() => removePhoto(photo.id)} aria-label={t("quickListing.removePhoto", { number: index + 1 })}>×</button>
              </figure>
            ))}
            {photos.length < maxPhotos && (
              <label className={`quick-listing-add${photos.length ? "" : " is-empty"}`}>
                <input type="file" accept="image/*" multiple onChange={addPhotos} className="quick-listing-file" aria-describedby="quick-photos-hint" />
                <span aria-hidden="true" className="quick-listing-add-icon">＋</span>
                <span>{preparing ? t("quickListing.preparing") : (photos.length ? t("quickListing.addMore") : t("quickListing.addPhotos"))}</span>
              </label>
            )}
          </div>
          <p id="quick-photos-hint" className="quick-listing-hint">{t("quickListing.photosHint", { count: maxPhotos })}</p>
          {photoError && <p role="alert" className="quick-listing-error">{photoError}</p>}
        </section>

        <fieldset className="quick-listing-step" disabled={!photos.length}>
          <legend><span className="quick-listing-step-number">2</span>{t("quickListing.detailsHeading")}</legend>
          {!photos.length && <p className="quick-listing-hint">{t("quickListing.photosFirst")}</p>}

          <label className="quick-listing-field">
            <span>{t("createListing.basic.species")}</span>
            <input
              list="quick-species-options"
              value={form.species}
              onChange={(event) => update("species", event.target.value)}
              maxLength={LISTING_LIMITS.speciesLength}
              placeholder={t("createListing.basic.speciesPlaceholder")}
              autoComplete="off"
              required
            />
            <datalist id="quick-species-options">
              {(speciesList || []).map((item) => <option key={item.id} value={getSpeciesLabel(t, item.name)} />)}
            </datalist>
          </label>
          {popular.length > 0 && (
            <div className="quick-listing-chips" role="group" aria-label={t("quickListing.popularSpecies")}>
              {popular.map((item) => {
                const label = getSpeciesLabel(t, item.name);
                return (
                  <button key={item.id} type="button" aria-pressed={species?.id === item.id} className="quick-listing-chip" onClick={() => update("species", label)}>{label}</button>
                );
              })}
            </div>
          )}
          {speciesList && form.species.trim() && !species && (
            <p className="quick-listing-hint">{t("speciesReview.notListed", { name: form.species.trim() })}</p>
          )}

          <div className="quick-listing-chips" role="radiogroup" aria-label={t("createListing.biological.sex")}>
            {SEXES.map((sex) => (
              <button key={sex} type="button" role="radio" aria-checked={form.sex === sex} className="quick-listing-chip" onClick={() => update("sex", sex)}>
                {t(`createListing.sex.${sex}`)}
              </button>
            ))}
          </div>
          <div className="quick-listing-chips" role="radiogroup" aria-label={t("createListing.biological.lifeStage")}>
            {LIFE_STAGES.map((stage) => (
              <button key={stage} type="button" role="radio" aria-checked={form.lifeStage === stage} className="quick-listing-chip" onClick={() => update("lifeStage", stage)}>
                {t(`createListing.lifeStages.${stage}`)}
              </button>
            ))}
          </div>

          <div className="quick-listing-row">
            <label className="quick-listing-field">
              <span>{t("quickListing.price")}</span>
              <input type="number" inputMode="numeric" min="0" max={LISTING_LIMITS.price} value={form.price} onChange={(event) => update("price", event.target.value)} placeholder="1500" required />
            </label>
            <label className="quick-listing-field">
              <span>{t("createListing.logistics.location")}</span>
              <select value={form.location} onChange={(event) => update("location", event.target.value)} required>
                <option value="">{t("createListing.logistics.locationPlaceholder")}</option>
                {LOCATION_KEYS.map((location) => <option key={location} value={location}>{t(`locations.${location}`)}</option>)}
              </select>
            </label>
          </div>

          <div className="quick-listing-chips" role="group" aria-label={t("createListing.logistics.shipping")}>
            {SHIPPING.map((method) => (
              <button key={method} type="button" aria-pressed={form.shippingMethods.includes(method)} className="quick-listing-chip" onClick={() => toggleShipping(method)}>
                {t(`createListing.shipping.${method}`)}
              </button>
            ))}
          </div>

          <details className="quick-listing-more">
            <summary>{t("quickListing.optional")}</summary>
            <label className="quick-listing-field">
              <span>{t("createListing.biological.genetics")}</span>
              <input value={form.genetics} onChange={(event) => update("genetics", event.target.value)} placeholder={t("quickListing.geneticsPlaceholder")} />
            </label>
            <label className="quick-listing-field">
              <span>{t("createListing.basic.titleLabel")}</span>
              <input value={form.title} onChange={(event) => update("title", event.target.value)} maxLength={LISTING_LIMITS.titleLength} placeholder={suggestedTitle} />
            </label>
            <label className="quick-listing-field">
              <span>{t("quickListing.notes")}</span>
              <textarea value={form.notes} onChange={(event) => update("notes", event.target.value)} maxLength={LISTING_LIMITS.descriptionLength} rows={3} />
            </label>
          </details>

          <label className="quick-listing-legal">
            <input type="checkbox" checked={form.legalAgreed} onChange={(event) => update("legalAgreed", event.target.checked)} required />
            <span>{t("createListing.logistics.compliance")}</span>
          </label>
        </fieldset>

        {duplicate && (
          <DuplicateNotice
            message={duplicate.message}
            duplicateOf={duplicate.duplicateOf}
            onConfirm={() => submit(true)}
            onDiscard={pending ? discardPending : undefined}
            busy={submitting}
          />
        )}
        {submitError && <p role="alert" className="quick-listing-error">{submitError}</p>}
        <button type="submit" className="quick-listing-submit" disabled={!canSubmit}>
          {submitting ? t("createListing.submitting") : t("quickListing.post")}
        </button>
        <p className="quick-listing-hint quick-listing-full-form">
          {t("quickListing.fullFormPrompt")} <Link to="/postinput">{t("quickListing.fullFormLink")}</Link>
        </p>
      </form>
    </main>
  );
}
