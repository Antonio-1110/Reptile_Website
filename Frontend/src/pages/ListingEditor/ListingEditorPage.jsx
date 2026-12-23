import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import "./ListingEditorPage.css";
import BasicDetailsSection from "./components/BasicDetailsSection";
import BiologicalDataSection from "./components/BiologicalDataSection";
import ClutchSection from "./components/ClutchSection";
import { CLUTCH_MIN_ANIMALS, newClutchRow } from "./clutchRows";
import BackLink from "../../components/ui/BackLink";
import CategorySwitch from "../../components/ui/CategorySwitch";
import LogisticsSection from "./components/LogisticsSection";
import MediaUploader from "./components/MediaUploader";
import RequiredMark from "./components/RequiredMark";
import { createListing, getCurrentProfile, getRawListing, getSexKey, getSpecies, listingPagePath, saveListingPhotos, updateListing } from "../../api/listingsApi";
import { getLocationKey } from "../../constants/locations";
import { matchSpecies } from "../../constants/species";
import { DEFAULT_EQUIPMENT_CATEGORY, DEFAULT_EQUIPMENT_CONDITION } from "../../constants/equipment";
import { errorText, toErrorState } from "../../utils/errorState";
import { existingPhoto, isBlobUrl } from "./mediaItems";
import { Link } from "react-router";
import ShareToLineButton from "../../components/listings/ShareToLineButton";
import DuplicateNotice from "../../components/listings/DuplicateNotice";

const EDITOR_CATEGORIES = ["live_animal", "enclosure"];

const initialFormData = {
  title: "",
  description: "",
  price: "",
  category: "live_animal",
  species: "", // the name shown or typed
  speciesId: null, // set when a species is picked from the list
  sex: "unsexed",
  genetics: "",
  lifeStage: "adult",
  ageYears: "",
  weight: "",
  size: "",
  diets: [],
  isRehoming: false, // a free adoption (the rehoming section); live animals only
  rehomingReason: "",
  openToTrades: false, // swaps: the seller would take a trade
  tradeWants: "",
  equipmentCategory: DEFAULT_EQUIPMENT_CATEGORY,
  condition: String(DEFAULT_EQUIPMENT_CONDITION),
  location: "",
  shippingMethods: [],
  legalAgreed: false,
  media: [],
  // A clutch listing: several animals, each with its own sex, morph, price and status (ClutchSection).
  isClutch: false,
  wasClutch: false,
  clutch: [],
  permitNumber: "", // only asked for species that need a permit (post/protected.py)
};

// API field → the form label it belongs to, so a server validation error says which field to fix.
const FIELD_LABEL_KEYS = {
  title: "createListing.basic.titleLabel",
  description: "createListing.basic.description",
  price: "createListing.basic.price",
  species: "createListing.basic.species",
  requested_species: "createListing.basic.species",
  sex: "createListing.biological.sex",
  genetics: "createListing.biological.genetics",
  life_stage: "createListing.biological.lifeStage",
  age_years: "createListing.biological.ageYears",
  weight_grams: "createListing.biological.weight",
  size_cm: "createListing.biological.size",
  diets: "createListing.biological.diet",
  is_rehoming: "rehoming.form.toggle",
  rehoming_reason: "rehoming.form.reason",
  location: "createListing.logistics.location",
  shipping_methods: "createListing.logistics.shipping",
  clutch: "clutch.heading",
  permit_number: "protectedSpecies.permitLabel",
};

// The listing's animals (API `clutch`) as editor rows, keeping each animal's id so saving updates it.
function clutchRows(animals) {
  return (animals || []).map((animal) => newClutchRow({
    id: animal.id,
    label: animal.label || "",
    sex: getSexKey(animal.sex),
    genetics: animal.genetics || "",
    price: animal.price != null ? String(Number(animal.price)) : "",
    status: animal.status,
  }));
}

function editPath(id, category) {
  return `/postinput?edit=${id}&category=${category}`;
}

// Kept photos preview from their real URL; only local blob previews need revoking.
function revokePreviews(media) {
  media.forEach(({ previewUrl, originalPreviewUrl }) => {
    if (isBlobUrl(previewUrl)) URL.revokeObjectURL(previewUrl);
    if (isBlobUrl(originalPreviewUrl) && originalPreviewUrl !== previewUrl) URL.revokeObjectURL(originalPreviewUrl);
  });
}

// `startRehoming`: opened from the rehoming section, so the form starts as a free rehoming.
// `copyId` (with `editCategory`): "List another like this" from My listings. The form starts with
// that listing's details but no photos, so the repost check (post/duplicates.py) still sees the new
// listing's own photos.
export default function ListingEditorPage({ editId = null, editCategory = null, copyId = null, startRehoming = false }) {
  const { t } = useTranslation();
  const isEditing = Boolean(editId);
  const isCopying = !isEditing && Boolean(copyId);
  const [copiedFrom, setCopiedFrom] = useState(null);
  const [formData, setFormData] = useState(() => (startRehoming && !editId ? { ...initialFormData, isRehoming: true } : initialFormData));
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState([]);
  // Set once a new listing is saved; the form is swapped for a summary so it can't be posted twice.
  const [created, setCreated] = useState(null);
  const [confirmingPhotos, setConfirmingPhotos] = useState(false);
  const photoDuplicateRef = useRef(false);
  const [quota, setQuota] = useState(null);
  const [quotaLoading, setQuotaLoading] = useState(true);
  const [quotaError, setQuotaError] = useState(null);
  const [coverIndex, setCoverIndex] = useState(0);
  const [listingLoading, setListingLoading] = useState(isEditing);
  const [listingLoadError, setListingLoadError] = useState(null);
  const [speciesList, setSpeciesList] = useState(null);
  // The listing's species review (API `species_review`), when it's waiting on one or was turned down.
  const [speciesReview, setSpeciesReview] = useState(null);
  // The listing's permit check (species that need a permit): { status, note }.
  const [permit, setPermit] = useState({ status: "", note: "" });
  // A repost of one of the seller's listings, stopped by the server: { message, duplicateOf }.
  const [duplicate, setDuplicate] = useState(null);
  const mediaRef = useRef(formData.media);
  // The listing's photos as loaded (cover first), to skip saving photos when nothing changed.
  const savedPhotosRef = useRef([]);

  mediaRef.current = formData.media;
  useEffect(() => () => revokePreviews(mediaRef.current), []);

  // Only feeds the species suggestions; without it the server still matches typed names.
  useEffect(() => {
    getSpecies().then(setSpeciesList).catch(() => setSpeciesList(null));
  }, []);

  useEffect(() => {
    getCurrentProfile()
      .then(setQuota)
      .catch((error) => setQuotaError(toErrorState(error, "createListing.errors.signInToPublish")))
      .finally(() => setQuotaLoading(false));
  }, []);

  // After saving, the photos just uploaded are the listing's own photos; reloading them means saving
  // again doesn't upload them a second time.
  const reloadSavedPhotos = async (listingId) => {
    const raw = await getRawListing(listingId, editCategory);
    const photos = raw.gallery?.length ? raw.gallery : [raw.image].filter(Boolean);
    savedPhotosRef.current = photos;
    revokePreviews(mediaRef.current);
    setCoverIndex(0);
    setFormData((current) => ({ ...current, media: photos.map(existingPhoto) }));
  };

  useEffect(() => {
    if (!isEditing) return;
    setListingLoading(true);
    getRawListing(editId, editCategory)
      .then((raw) => {
        const photos = raw.gallery?.length ? raw.gallery : [raw.image].filter(Boolean);
        savedPhotosRef.current = photos;
        setCoverIndex(0);
        setSpeciesReview(raw.species_review || null);
        setFormData((current) => ({
          ...current,
          title: raw.title || "",
          description: raw.description || "",
          price: raw.price != null ? String(raw.price) : "",
          category: editCategory === "equipment" ? "enclosure" : "live_animal",
          species: raw.species_name || raw.species_review?.name || "",
          speciesId: raw.species ?? null,
          sex: getSexKey(raw.sex),
          genetics: raw.genetics || "",
          lifeStage: raw.life_stage || "adult",
          ageYears: raw.age_years != null ? String(raw.age_years) : "",
          weight: raw.weight_grams != null ? String(raw.weight_grams) : "",
          size: raw.size_cm != null ? String(raw.size_cm) : "",
          diets: raw.diets || [],
          isRehoming: Boolean(raw.is_rehoming),
          rehomingReason: raw.rehoming_reason || "",
          openToTrades: Boolean(raw.open_to_trades),
          tradeWants: raw.trade_wants || "",
          equipmentCategory: raw.category || DEFAULT_EQUIPMENT_CATEGORY,
          condition: String(raw.condition ?? DEFAULT_EQUIPMENT_CONDITION),
          location: getLocationKey(raw.location),
          shippingMethods: raw.shipping_methods || [],
          legalAgreed: true,
          media: photos.map(existingPhoto),
          isClutch: Boolean(raw.clutch?.length),
          wasClutch: Boolean(raw.clutch?.length),
          clutch: clutchRows(raw.clutch),
          permitNumber: raw.permit_number || "",
        }));
        setPermit({ status: raw.permit_status || "", note: raw.permit_note || "" });
      })
      .catch((error) => setListingLoadError(toErrorState(error, "createListing.errors.loadForEdit")))
      .finally(() => setListingLoading(false));
  }, [isEditing, editId, editCategory]);

  useEffect(() => {
    if (!isCopying) return;
    getRawListing(copyId, editCategory)
      .then((raw) => {
        setCopiedFrom(raw.title || "");
        // Details that describe this kind of animal or item carry over; what belongs to the one
        // animal (photos, clutch rows, its permit) and the seller's agreement to the rules don't.
        setFormData((current) => ({
          ...current,
          title: raw.title || "",
          description: raw.description || "",
          price: raw.price != null ? String(raw.price) : "",
          category: editCategory === "equipment" ? "enclosure" : "live_animal",
          species: raw.species_name || "",
          speciesId: raw.species ?? null,
          sex: getSexKey(raw.sex),
          genetics: raw.genetics || "",
          lifeStage: raw.life_stage || "adult",
          ageYears: raw.age_years != null ? String(raw.age_years) : "",
          weight: raw.weight_grams != null ? String(raw.weight_grams) : "",
          size: raw.size_cm != null ? String(raw.size_cm) : "",
          diets: raw.diets || [],
          isRehoming: Boolean(raw.is_rehoming),
          rehomingReason: raw.rehoming_reason || "",
          openToTrades: Boolean(raw.open_to_trades),
          tradeWants: raw.trade_wants || "",
          equipmentCategory: raw.category || DEFAULT_EQUIPMENT_CATEGORY,
          condition: String(raw.condition ?? DEFAULT_EQUIPMENT_CONDITION),
          location: getLocationKey(raw.location),
          shippingMethods: raw.shipping_methods || [],
        }));
      })
      .catch((error) => setListingLoadError(toErrorState(error, "createListing.errors.loadForEdit")));
  }, [isCopying, copyId, editCategory]);

  const updateFormData = (event) => {
    const { name, value, type, checked } = event.target;
    setFormData((current) => ({ ...current, [name]: type === "checkbox" ? checked : value }));
    setSubmitted(false);
  };

  const updateField = (name, value) => {
    setFormData((current) => ({ ...current, [name]: value }));
    setSubmitted(false);
  };

  const handleCategoryChange = (value) => {
    setFormData((current) => ({
      ...current,
      category: value,
      ...(value !== "live_animal" ? { species: "", speciesId: null, isRehoming: false, rehomingReason: "" } : {}),
    }));
    setSubmitted(false);
  };

  const toggleClutch = (isClutch) => {
    setFormData((current) => ({
      ...current,
      isClutch,
      // Switching it on starts with two blank animals, the fewest a clutch can have.
      clutch: isClutch && current.clutch.length === 0 ? [newClutchRow(), newClutchRow()] : current.clutch,
    }));
    setSubmitted(false);
  };

  const toggleShippingMethod = (method) => {
    setFormData((current) => ({
      ...current,
      shippingMethods: current.shippingMethods.includes(method)
        ? current.shippingMethods.filter((item) => item !== method)
        : [...current.shippingMethods, method],
    }));
  };

  const toggleDiet = (diet) => {
    setFormData((current) => ({
      ...current,
      diets: current.diets.includes(diet)
        ? current.diets.filter((item) => item !== diet)
        : [...current.diets, diet],
    }));
  };

  const isClutch = formData.category === "live_animal" && formData.isClutch && !formData.isRehoming;
  const clutchTooSmall = isClutch && formData.clutch.length < CLUTCH_MIN_ANIMALS;

  // One line per problem; field errors name the field so the seller knows where to look.
  const describeError = (error, fallbackKey) => {
    const fields = Object.entries(error.fields || {});
    if (!fields.length) return [error.message || t(fallbackKey)];
    return fields.map(([field, message]) => (FIELD_LABEL_KEYS[field]
      ? t("createListing.errors.field", { field: t(FIELD_LABEL_KEYS[field]), message })
      : message));
  };

  // Photos are saved after the listing itself: kept photos by URL, new ones uploaded, cover first.
  // Returns the upload error message, or null when the photos were saved (or didn't change).
  const uploadPhotos = async (listingId, confirmNotDuplicate = false) => {
    const { media } = formData;
    const ordered = media.length ? [media[coverIndex], ...media.filter((_, index) => index !== coverIndex)] : [];
    const items = ordered.map((item) => (item.existingUrl ? { url: item.existingUrl } : { file: item.file }));
    const unchanged = items.length === savedPhotosRef.current.length
      && items.every((item, index) => item.url === savedPhotosRef.current[index]);
    if (unchanged) return null;
    const category = formData.category === "live_animal" ? "live_animal" : "equipment";
    try {
      await saveListingPhotos(listingId, category, items, { confirmNotDuplicate });
      return null;
    } catch (error) {
      if (error.duplicateOf && isEditing) setDuplicate({ message: error.message, duplicateOf: error.duplicateOf });
      photoDuplicateRef.current = Boolean(error.duplicateOf);
      return error.message;
    }
  };


  // The new listing is saved but its photos looked like another listing's: the seller says it's a
  // different animal, so the same photos go up with the confirmation.
  const confirmCreatedPhotos = async () => {
    setConfirmingPhotos(true);
    const photoError = await uploadPhotos(created.id, true);
    setCreated((current) => ({ ...current, photoError, photoDuplicate: Boolean(photoError) && photoDuplicateRef.current }));
    setConfirmingPhotos(false);
  };

  // A typed name that is exactly a listed species (say its label in the UI language, which the server
  // doesn't know) is sent as that species rather than held for review.
  const withResolvedSpecies = (data) => {
    if (data.category !== "live_animal" || data.speciesId) return data;
    const exact = matchSpecies(t, speciesList || [], data.species).exact;
    return exact ? { ...data, speciesId: exact.id } : data;
  };

  const startAnotherListing = () => {
    revokePreviews(formData.media);
    setFormData({ ...initialFormData, category: formData.category });
    setCoverIndex(0);
    setCreated(null);
    setSubmitted(false);
    window.scrollTo(0, 0);
  };

  // `confirmNotDuplicate`: the seller said this isn't a repost, after the server said it looked like one.
  const handleSubmit = async (event, confirmNotDuplicate = false) => {
    event?.preventDefault();
    setSubmitted(false);
    setSubmitError([]);
    setDuplicate(null);
    const data = { ...formData, confirmNotDuplicate };
    if (isEditing) {
      setSubmitting(true);
      try {
        const saved = await updateListing(editId, withResolvedSpecies(data));
        setSpeciesReview(saved?.species_review || null);
        // Animals added in this edit now have ids; saving again must update them, not add them twice.
        if (saved?.clutch) setFormData((current) => ({ ...current, clutch: clutchRows(saved.clutch), wasClutch: saved.clutch.length > 0 }));
        if (saved) setPermit({ status: saved.permit_status || "", note: saved.permit_note || "" });
        const photoError = await uploadPhotos(editId, confirmNotDuplicate);
        if (photoError) {
          setSubmitError([t("createListing.errors.photosOnEdit", { reason: photoError })]);
        } else {
          await reloadSavedPhotos(editId);
          setSubmitted(true);
        }
      } catch (error) {
        setSubmitError(describeError(error, "createListing.errors.update"));
      } finally {
        setSubmitting(false);
      }
      return;
    }
    if (!quota || quota.remaining_post_count <= 0) {
      setSubmitError([t("createListing.quotaReached")]);
      return;
    }
    setSubmitting(true);
    try {
      const listing = await createListing(withResolvedSpecies(data));
      photoDuplicateRef.current = false;
      const photoError = await uploadPhotos(listing.id, confirmNotDuplicate);
      const photoDuplicate = Boolean(photoError) && photoDuplicateRef.current;
      // The API's category ("equipment"), not the form's "enclosure", so the links below reach the right page.
      const category = formData.category === "live_animal" ? "live_animal" : "equipment";
      setCreated({ id: listing.id, category, title: listing.title, photoError, photoDuplicate, permitStatus: listing.permit_status || "", speciesReview: listing.species_review, price: formData.price === "" ? null : formData.price, location: formData.location, isRehoming: category === "live_animal" && formData.isRehoming });
      window.scrollTo(0, 0);
      // The quota only feeds the notice for the next listing; failing to refresh it isn't worth an error.
      getCurrentProfile().then(setQuota).catch(() => {});
    } catch (error) {
      if (error.duplicateOf) setDuplicate({ message: error.message, duplicateOf: error.duplicateOf });
      else setSubmitError(describeError(error, "createListing.errors.publish"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <main className="listing-editor-page">
        <div className="listing-editor-card">
        <BackLink to={isEditing ? "/my-listings" : "/marketplace"}>
          {isEditing ? t("createListing.edit.back") : t("navigation.backToMarketplace")}
        </BackLink>
        <h1 className="listing-editor-title">{isEditing ? t("createListing.edit.heading") : t("createListing.heading")}</h1>
        <p className="listing-editor-subtitle">{isEditing ? t("createListing.edit.subtitle") : t("createListing.subtitle")}</p>
        {listingLoadError && <p role="alert" className="listing-editor-notice listing-editor-notice--error">{errorText(t, listingLoadError)}</p>}
        {isEditing && speciesReview && (
          <p className="listing-editor-notice listing-editor-species-review" role="status">
            {speciesReview.status === "rejected"
              ? t("speciesReview.rejectedNotice", { name: speciesReview.name })
              : t("speciesReview.pendingNotice", { name: speciesReview.name })}
            {speciesReview.status === "rejected" && speciesReview.note && <> {t("speciesReview.reason", { note: speciesReview.note })}</>}
          </p>
        )}
        {isEditing && ["needed", "pending", "rejected"].includes(permit.status) && (
          <p className="listing-editor-notice listing-editor-species-review" role="status">
            {t(`protectedSpecies.status.${permit.status}`)}
            {permit.status === "rejected" && permit.note && <> {t("speciesReview.reason", { note: permit.note })}</>}
          </p>
        )}
        {isCopying && copiedFrom !== null && (
          <p className="listing-editor-notice" role="status">{t("siteExtras.copyListing.notice", { title: copiedFrom })}</p>
        )}
        {!isEditing && quota && <p className="listing-editor-notice">{t("createListing.quota", { remaining: quota.remaining_post_count, max: quota.max_post_count })}</p>}
        {!isEditing && quotaError && <p role="alert" className="listing-editor-notice listing-editor-notice--error">{errorText(t, quotaError)}</p>}
        {!isEditing && quota && quota.remaining_post_count === 0 && <p role="alert" className="listing-editor-notice listing-editor-notice--error">{t("createListing.quotaReached")}</p>}
        {created ? (
          <section className="listing-editor-created" role="status">
            <h2>{created.speciesReview ? t("speciesReview.createdHeading") : t("createListing.created.heading")}</h2>
            {created.speciesReview
              ? <p className="listing-editor-species-review">{t("speciesReview.createdPending", { name: created.speciesReview.name })}</p>
              : <p>{t("createListing.created.body", { title: created.title })}</p>}
            {created.photoError && (
              <p className="listing-editor-result--error">
                {t("createListing.errors.photos", { reason: created.photoError })}{" "}
                <Link to={editPath(created.id, created.category)}>{t("createListing.created.addPhotos")}</Link>
              </p>
            )}
            {created.permitStatus === "pending" && <p className="listing-editor-species-review">{t("protectedSpecies.createdPending")}</p>}
            {created.photoDuplicate && (
              <button type="button" onClick={confirmCreatedPhotos} disabled={confirmingPhotos} className="listing-editor-confirm-photos">
                {confirmingPhotos ? t("sellerTools.saving") : t("sellerTools.confirmPhotos")}
              </button>
            )}
            {!created.speciesReview && !created.permitStatus && <ShareToLineButton listing={created} />}
            <div className="listing-editor-created-actions">
              <Link to={listingPagePath(created.id, created.category)} className="listing-editor-created-primary">{t("createListing.created.view")}</Link>
              <Link to="/my-listings">{t("createListing.created.myListings")}</Link>
              <button type="button" onClick={startAnotherListing}>{t("createListing.created.another")}</button>
            </div>
          </section>
        ) : listingLoading ? (
          <p className="listing-editor-loading">{t("createListing.loading")}</p>
        ) : (
        <form onSubmit={handleSubmit} className="listing-editor-form">
          <p className="listing-form-hint listing-editor-required-note"><RequiredMark /> {t("requiredFields.note")}</p>
          {/* "enclosure" is the equipment category; the editor maps it to the equipment endpoint. A
              listing can't move between the two endpoints, so the switch is locked when editing. */}
          <CategorySwitch
            className="category-switch-section"
            labelClassName="listing-form-label"
            label={t("createListing.basic.category")}
            options={EDITOR_CATEGORIES.map((value) => ({ value, label: t(`createListing.categories.${value}`) }))}
            value={formData.category}
            onChange={handleCategoryChange}
            disabled={isEditing}
            hint={isEditing && <p className="listing-form-hint">{t("createListing.basic.categoryLocked")}</p>}
          />
          <MediaUploader
            files={formData.media}
            coverIndex={coverIndex}
            maxCount={quota?.max_images_per_post}
            onChange={(files) => updateField("media", files)}
            onCoverChange={setCoverIndex}
          />
          <BasicDetailsSection
            formData={formData}
            priceFromClutch={isClutch}
            onChange={updateFormData}
            speciesList={speciesList}
            onSpeciesChange={(species, speciesId) => {
              setFormData((current) => ({ ...current, species, speciesId }));
              setSubmitted(false);
            }}
          />
          {formData.category === "live_animal" && (
            <BiologicalDataSection
              formData={formData}
              onChange={updateFormData}
              hideSex={isClutch}
              onSexChange={(sex) => updateField("sex", sex)}
              onGeneticsChange={(event) => updateField("genetics", event.target.value)}
              onDietChange={toggleDiet}
            />
          )}
          {/* A free adoption is one animal, so a rehoming listing has no clutch. */}
          {formData.category === "live_animal" && !formData.isRehoming && (
            <ClutchSection
              isClutch={formData.isClutch}
              rows={formData.clutch}
              maxAnimals={quota?.max_clutch_animals}
              onToggle={toggleClutch}
              onRowsChange={(rows) => updateField("clutch", rows)}
            />
          )}
          <LogisticsSection formData={formData} onChange={updateFormData} onShippingChange={toggleShippingMethod} />
          <button
            type="submit"
            disabled={!formData.legalAgreed || submitting || clutchTooSmall || (!isEditing && (quotaLoading || !quota || quota.remaining_post_count === 0))}
            aria-describedby={!formData.legalAgreed ? "listing-editor-submit-hint" : undefined}
            className="listing-editor-submit"
          >
            {isEditing
              ? (submitting ? t("createListing.edit.saving") : t("createListing.edit.save"))
              : (submitting ? t("createListing.submitting") : t("createListing.submit"))}
          </button>
          {!formData.legalAgreed && (
            <p id="listing-editor-submit-hint" className="listing-editor-result listing-editor-hint">{t("createListing.complianceHint")}</p>
          )}
          {duplicate && (
            <DuplicateNotice
              message={duplicate.message}
              duplicateOf={duplicate.duplicateOf}
              onConfirm={() => handleSubmit(null, true)}
              busy={submitting}
            />
          )}
          {submitError.length > 0 && (
            <div role="alert" className="listing-editor-result listing-editor-result--error">
              {submitError.map((line) => <p key={line}>{line}</p>)}
            </div>
          )}
          <div role="status">
            {submitted && (
              <p className="listing-editor-result listing-editor-result--success">
                {t("createListing.edit.success")}{" "}
                <Link to={listingPagePath(editId, formData.category === "live_animal" ? "live_animal" : "equipment")}>{t("createListing.created.view")}</Link>
              </p>
            )}
          </div>
        </form>
        )}
        </div>
      </main>
    </>
  );
}
