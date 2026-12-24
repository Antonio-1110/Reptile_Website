import '../Tools/ToolPage.css';
import './Passports.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useNavigate, useSearchParams } from 'react-router';
import { getListing, getMyListings, getSpecies } from '../../api/listingsApi';
import { createClutch, createPassport, getMyPassports, getPassport, todayIso, updatePassport } from '../../api/passportsApi';
import SceneArt from '../../components/art/SceneArt';
import BackLink from '../../components/ui/BackLink';
import { getSpeciesLabel } from '../../constants/species';
import usePageMeta from '../../hooks/usePageMeta';
import { errorText, toErrorState } from '../../utils/errorState';
import { displayName, sexLabel } from './passportFormat';

const EMPTY = {
  name: '', species: '', sex: 'unsexed', genetics: '', hatchDate: '', sire: '', dam: '', sireNote: '', damNote: '',
  originNote: '', careNotes: '', listing: '', clutchAnimal: '', isPublic: true, iBredThis: true, count: 4, namePrefix: '',
};

function fromPassport(passport) {
  return {
    ...EMPTY,
    name: passport.name, species: passport.species ?? '', sex: passport.sex, genetics: passport.genetics,
    hatchDate: passport.hatch_date || '', sire: passport.sire || '', dam: passport.dam || '',
    sireNote: passport.sire_note, damNote: passport.dam_note, originNote: passport.origin_note,
    careNotes: passport.care_notes, listing: passport.listing ?? '', clutchAnimal: passport.clutch_animal ?? '', isPublic: passport.is_public,
    iBredThis: Boolean(passport.bred_by) && passport.keepers === 1,
  };
}

// The listing editor's sex names (male/female) or codes, as the passport stores them.
function sexFromListing(sex) {
  if (sex === '1.0' || sex === 'male') return '1.0';
  if (sex === '0.1' || sex === 'female') return '0.1';
  return 'unsexed';
}

// New passport, a whole clutch (mode="clutch") or editing one (`code`). `?listing=<id>` fills a new
// passport in from one of the seller's listings, which is the quickest way to start.
export default function PassportFormPage({ mode = 'single', code = null }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const listingParam = params.get('listing');
  const clutch = mode === 'clutch';
  const title = code ? t('passports.editTitle') : clutch ? t('passports.clutchTitle') : t('passports.newTitle');
  usePageMeta(title);

  const [values, setValues] = useState(EMPTY);
  const [loaded, setLoaded] = useState(!code);
  const [existing, setExisting] = useState(null);
  const [speciesList, setSpeciesList] = useState([]);
  const [animals, setAnimals] = useState([]);
  const [listings, setListings] = useState([]);
  // The animals of the chosen listing when it's a clutch, so the passport can name which one it is.
  const [clutchAnimals, setClutchAnimals] = useState([]);
  const [prefilledFrom, setPrefilledFrom] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    getSpecies().then(setSpeciesList).catch(() => {});
    getMyPassports().then(setAnimals).catch(() => {});
    getMyListings()
      .then((all) => {
        const live = all.filter((item) => item.category === 'live_animal');
        setListings(live);
        const source = listingParam && live.find((item) => String(item.id) === listingParam);
        if (source && !code) {
          setPrefilledFrom(source.title);
          setValues((current) => ({
            ...current, listing: source.id, species: source.species ?? '', sex: sexFromListing(source.sex),
            genetics: source.genetics || '', name: current.name || source.title.slice(0, 60),
          }));
        }
      })
      .catch(() => {});
  }, [code, listingParam]);

  const chosenListing = listings.find((item) => String(item.id) === String(values.listing));
  const chosenIsClutch = Boolean(chosenListing?.clutch_summary);
  useEffect(() => {
    if (!chosenIsClutch) return undefined;
    let ignore = false;
    getListing(chosenListing.id)
      .then((listing) => { if (!ignore) setClutchAnimals(listing.clutch); })
      .catch(() => { if (!ignore) setClutchAnimals([]); });
    return () => { ignore = true; };
  }, [chosenIsClutch, chosenListing?.id]);

  useEffect(() => {
    if (!code) return;
    getPassport(code)
      .then((passport) => {
        if (!passport.is_mine) {
          navigate(`/passports/${code}`, { replace: true });
          return;
        }
        setExisting(passport);
        setValues(fromPassport(passport));
        setLoaded(true);
      })
      .catch((caught) => setError(toErrorState(caught, 'passports.loadError')));
  }, [code, navigate]);

  const set = (name) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setValues((current) => ({ ...current, [name]: value }));
  };

  const others = animals.filter((animal) => animal.code !== code);
  // After a sale the parents belong to the breeder, not to this keeper: keep them selectable.
  const withCurrent = (list, current) => (current && !list.some((animal) => animal.code === current.code) ? [current, ...list] : list);
  const sires = withCurrent(others.filter((animal) => animal.sex !== '0.1'), existing?.sire_info);
  const dams = withCurrent(others.filter((animal) => animal.sex !== '1.0'), existing?.dam_info);
  const canClaimBreeder = !existing || existing.keepers === 1;

  const submit = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      if (clutch) {
        await createClutch({
          count: Number(values.count), name_prefix: values.namePrefix.trim(), species: values.species || null,
          hatch_date: values.hatchDate || null, sire: values.sire || null, dam: values.dam || null,
          sire_note: values.sireNote.trim(), dam_note: values.damNote.trim(), care_notes: values.careNotes.trim(),
          is_public: values.isPublic,
        });
        navigate('/passports');
        return;
      }
      const saved = code ? await updatePassport(code, values) : await createPassport(values);
      navigate(`/passports/${saved.code}`);
    } catch (caught) {
      setError(toErrorState(caught, 'passports.saveError'));
      setSaving(false);
    }
  };

  const back = code ? `/passports/${code}` : '/passports';

  return (
    <div className="tool-page">
      <div className="tool-page-inner tool-page-inner--narrow">
        <BackLink to={back}>{code ? t('passports.pageTitle') : t('passports.back')}</BackLink>
        <header className="passport-form-head" data-tone={clutch ? 'moss' : 'teal'}>
          <div>
            <h1>{title}</h1>
            {clutch && <p>{t('passports.clutchIntro')}</p>}
          </div>
          <SceneArt scene={clutch ? 'hatches' : 'passports'} />
        </header>
        {prefilledFrom && <p className="tool-success" role="status">{t('passports.fromListing', { title: prefilledFrom })}</p>}
        {!loaded && !error && <p role="status">{t('passports.loading')}</p>}

        {loaded && (
          <form className="tool-card tool-form" onSubmit={submit} noValidate>
            {clutch ? (
              <div className="tool-form-row">
                <label>
                  <span>{t('passports.clutchCount')}</span>
                  <input type="number" inputMode="numeric" min="1" max="30" value={values.count} onChange={set('count')} required />
                </label>
                <label>
                  <span>{t('passports.clutchPrefix')}</span>
                  <input value={values.namePrefix} maxLength={40} onChange={set('namePrefix')} placeholder="BP-26A" />
                  <small className="passport-hint">{t('passports.clutchPrefixHint')}</small>
                </label>
              </div>
            ) : (
              <label>
                <span>{t('passports.name')}</span>
                <input value={values.name} maxLength={60} onChange={set('name')} placeholder={t('passports.namePlaceholder')} />
              </label>
            )}

            <div className="tool-form-row">
              <label>
                <span>{t('passports.species')}</span>
                <select value={values.species} onChange={set('species')}>
                  <option value="">{t('passports.speciesPick')}</option>
                  {speciesList.map((species) => <option key={species.id} value={species.id}>{getSpeciesLabel(t, species.name)}</option>)}
                </select>
              </label>
              <label>
                <span>{t('passports.hatchDate')}</span>
                <input type="date" value={values.hatchDate} max={todayIso()} onChange={set('hatchDate')} />
              </label>
              {!clutch && (
                <label>
                  <span>{t('passports.sex')}</span>
                  <select value={values.sex} onChange={set('sex')}>
                    {['1.0', '0.1', 'unsexed'].map((sex) => <option key={sex} value={sex}>{sexLabel(t, sex)}</option>)}
                  </select>
                </label>
              )}
            </div>

            {!clutch && (
              <label>
                <span>{t('passports.genes')}</span>
                <input value={values.genetics} maxLength={300} onChange={set('genetics')} placeholder={t('passports.genesPlaceholder')} />
              </label>
            )}

            <fieldset className="passport-fieldset">
              <legend>{t('passports.parents')}</legend>
              <div className="tool-form-row">
                <label>
                  <span>{t('passports.sirePick')}</span>
                  <select value={values.sire} onChange={set('sire')}>
                    <option value="">{t('passports.parentNone')}</option>
                    {sires.map((animal) => <option key={animal.code} value={animal.code}>{displayName(t, animal)} · {sexLabel(t, animal.sex)}{animal.genetics ? ` · ${animal.genetics}` : ''}</option>)}
                  </select>
                </label>
                <label>
                  <span>{t('passports.damPick')}</span>
                  <select value={values.dam} onChange={set('dam')}>
                    <option value="">{t('passports.parentNone')}</option>
                    {dams.map((animal) => <option key={animal.code} value={animal.code}>{displayName(t, animal)} · {sexLabel(t, animal.sex)}{animal.genetics ? ` · ${animal.genetics}` : ''}</option>)}
                  </select>
                </label>
              </div>
              <div className="tool-form-row">
                {!values.sire && (
                  <label>
                    <span>{t('passports.sireNote')}</span>
                    <input value={values.sireNote} maxLength={120} onChange={set('sireNote')} placeholder={t('passports.parentNotePlaceholder')} />
                  </label>
                )}
                {!values.dam && (
                  <label>
                    <span>{t('passports.damNote')}</span>
                    <input value={values.damNote} maxLength={120} onChange={set('damNote')} placeholder={t('passports.parentNotePlaceholder')} />
                  </label>
                )}
              </div>
            </fieldset>

            {!clutch && canClaimBreeder && (
              <label className="passport-check">
                <input type="checkbox" checked={values.iBredThis} onChange={set('iBredThis')} />
                <span>{t('passports.iBredThis')}<small className="passport-hint">{t('passports.iBredThisHint')}</small></span>
              </label>
            )}
            {!clutch && !values.iBredThis && (
              <label>
                <span>{t('passports.originNote')}</span>
                <input value={values.originNote} maxLength={200} onChange={set('originNote')} placeholder={t('passports.originPlaceholder')} />
              </label>
            )}

            <label>
              <span>{t('passports.careNotes')}</span>
              <textarea rows={3} maxLength={2000} value={values.careNotes} onChange={set('careNotes')} placeholder={t('passports.careNotesPlaceholder')} />
            </label>

            {!clutch && listings.length > 0 && (
              <label>
                <span>{t('passports.listingPick')}</span>
                <select
                  value={values.listing}
                  onChange={(event) => setValues((current) => ({ ...current, listing: event.target.value, clutchAnimal: '' }))}
                >
                  <option value="">{t('passports.listingNone')}</option>
                  {listings.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}
                </select>
              </label>
            )}
            {!clutch && chosenIsClutch && clutchAnimals.length > 0 && (
              <label>
                <span>{t('passports.clutchAnimalPick')}</span>
                <select value={values.clutchAnimal} onChange={set('clutchAnimal')}>
                  <option value="">{t('passports.clutchAnimalNone')}</option>
                  {clutchAnimals.map((animal, index) => (
                    <option key={animal.id} value={animal.id}>{animal.label || t('clutch.unnamed', { number: index + 1 })}</option>
                  ))}
                </select>
              </label>
            )}

            <label className="passport-check">
              <input type="checkbox" checked={values.isPublic} onChange={set('isPublic')} />
              <span>{t('passports.isPublic')}<small className="passport-hint">{t('passports.isPublicHint')}</small></span>
            </label>

            {error && <p className="tool-error" role="alert">{errorText(t, error)}</p>}
            <div className="tool-actions">
              <button type="submit" disabled={saving}>
                {saving ? t('passports.saving') : code ? t('passports.save') : clutch ? t('passports.createClutch', { count: Number(values.count) || 0 }) : t('passports.create')}
              </button>
              <button type="button" onClick={() => navigate(back)}>{t('passports.cancel')}</button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
