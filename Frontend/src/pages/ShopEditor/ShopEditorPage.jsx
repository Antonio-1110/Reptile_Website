import '../Tools/ToolPage.css';
import './ShopEditorPage.css';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { getCurrentProfile } from '../../api/listingsApi';
import {
  addBreedingAnimal, deleteBreedingAnimal, getMyBreedingAnimals, getMyShop, removeShopBanner,
  reorderBreedingAnimals, saveShopStory, updateBreedingAnimal, uploadShopBanner,
} from '../../api/shopApi';
import ShopShareBox from '../../components/shop/ShopShareBox';
import { errorText, toErrorState } from '../../utils/errorState';
import { shopPath } from '../../utils/shopLink';
import PageHero from '../../components/ui/PageHero';
import SceneArt from '../../components/art/SceneArt';
import { SpeciesTile } from '../../components/art/ReptileArt';
import BreedingAnimalForm from './BreedingAnimalForm';

// Matches Shop.story's max_length (backend shop/models.py); the server enforces it.
const STORY_MAX_LENGTH = 2000;

// Where a seller sets up their shop page: banner, story and breeding animals. The page itself is their
// seller page, at /@username.
export default function ShopEditorPage() {
  const { t } = useTranslation();
  const [account, setAccount] = useState(null);
  const [shop, setShop] = useState(null);
  const [animals, setAnimals] = useState(null);
  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    Promise.all([getCurrentProfile(), getMyShop(), getMyBreedingAnimals()])
      .then(([profile, loadedShop, loadedAnimals]) => {
        setAccount(profile);
        setShop(loadedShop);
        setAnimals(loadedAnimals);
      })
      .catch((error) => setLoadError(toErrorState(error, 'shop.editor.loadError')));
  }, []);

  if (loadError) {
    return <div className="tool-page"><div className="tool-page-inner"><p className="tool-error" role="alert">{errorText(t, loadError)}</p></div></div>;
  }
  if (!shop) {
    return <div className="tool-page"><div className="tool-page-inner"><p role="status">{t('shop.editor.loading')}</p></div></div>;
  }

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero
          title={t('shop.editor.title')}
          lead={t('shop.editor.intro')}
          scene="shop"
          tone="amber"
          actions={<Link to={shopPath(account.username)}>{t('shop.editor.view')}</Link>}
        />
        {/* The steps in the order a new seller does them: banner, story, animals, then share the link. */}
        <div className="shop-editor-steps">
          <BannerSection shop={shop} onChange={setShop} />
          <StorySection shop={shop} onChange={setShop} />
          <AnimalsSection animals={animals} onChange={setAnimals} />
          <section className="tool-card shop-editor-link">
            <StepHeading number={4}>{t('shop.editor.linkHeading')}</StepHeading>
            <p>{t('shop.editor.publicNote')}</p>
            <p className="tool-meta">{t('shop.editor.usernameNote', { count: account.username_change_days })}</p>
            <ShopShareBox username={account.username} displayName={account.first_name || account.username} className="shop-editor-share" />
          </section>
        </div>
      </div>
    </div>
  );
}

// The number is only for the eye: the heading's name stays the plain title.
function StepHeading({ number, id, children }) {
  return (
    <div className="shop-editor-step">
      <span aria-hidden="true">{number}</span>
      <h2 id={id}>{children}</h2>
    </div>
  );
}

function BannerSection({ shop, onChange }) {
  const { t } = useTranslation();
  const inputRef = useRef(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const run = async (action) => {
    setBusy(true);
    setError(null);
    try {
      onChange(await action());
    } catch (caught) {
      setError(toErrorState(caught, 'shop.editor.bannerError'));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <section className="tool-card shop-editor-banner-card" aria-labelledby="shop-banner-heading">
      <StepHeading number={1} id="shop-banner-heading">{t('shop.editor.bannerHeading')}</StepHeading>
      <p className="tool-meta">{t('shop.editor.bannerHint')}</p>
      {shop.bannerUrl ? (
        <img className="shop-editor-banner" src={shop.bannerUrl} alt={t('shop.editor.bannerPreview')} />
      ) : (
        <div className="shop-editor-banner shop-editor-banner--empty" data-tone="amber">
          <SceneArt scene="shop" />
          <span>{t('shop.editor.noBanner')}</span>
        </div>
      )}
      {error && <p className="tool-error" role="alert">{errorText(t, error)}</p>}
      <div className="tool-actions">
        <label className={`shop-editor-file${busy ? ' is-disabled' : ''}`}>
          {busy ? t('shop.editor.uploading') : t(shop.bannerUrl ? 'shop.editor.changeBanner' : 'shop.editor.uploadBanner')}
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) run(() => uploadShopBanner(file));
            }}
          />
        </label>
        {shop.bannerUrl && (
          <button type="button" disabled={busy} onClick={() => run(removeShopBanner)}>{t('shop.editor.removeBanner')}</button>
        )}
      </div>
    </section>
  );
}

function StorySection({ shop, onChange }) {
  const { t } = useTranslation();
  const [story, setStory] = useState(shop.story);
  const [state, setState] = useState({ saving: false, saved: false, error: null });

  const save = async (event) => {
    event.preventDefault();
    setState({ saving: true, saved: false, error: null });
    try {
      const saved = await saveShopStory(story);
      onChange(saved);
      setStory(saved.story);
      setState({ saving: false, saved: true, error: null });
    } catch (caught) {
      setState({ saving: false, saved: false, error: toErrorState(caught, 'shop.editor.storyError') });
    }
  };

  return (
    <section className="tool-card shop-editor-story" aria-labelledby="shop-story-editor-heading">
      <StepHeading number={2} id="shop-story-editor-heading">{t('shop.editor.storyHeading')}</StepHeading>
      <form className="tool-form" onSubmit={save}>
        <label>
          {t('shop.editor.storyLabel')}
          <textarea
            rows={7}
            maxLength={STORY_MAX_LENGTH}
            value={story}
            placeholder={t('shop.editor.storyPlaceholder')}
            onChange={(event) => {
              setStory(event.target.value);
              setState((current) => ({ ...current, saved: false }));
            }}
          />
        </label>
        <p className="tool-meta">{t('shop.editor.characters', { count: story.length, max: STORY_MAX_LENGTH })}</p>
        {state.error && <p className="tool-error" role="alert">{errorText(t, state.error)}</p>}
        <div className="tool-actions">
          <button type="submit" disabled={state.saving}>{state.saving ? t('shop.editor.saving') : t('shop.editor.saveStory')}</button>
          <span className="tool-success" role="status">{state.saved ? t('shop.editor.saved') : ''}</span>
        </div>
      </form>
    </section>
  );
}

function AnimalsSection({ animals, onChange }) {
  const { t } = useTranslation();
  // null: no form; 'new': adding; an animal: editing it.
  const [editing, setEditing] = useState(null);
  const [confirmingDelete, setConfirmingDelete] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const save = async (fields, photo, removePhoto) => {
    if (editing === 'new') {
      const added = await addBreedingAnimal(fields, photo);
      onChange([...animals, added]);
    } else {
      const updated = await updateBreedingAnimal(editing.id, fields, photo, removePhoto);
      onChange(animals.map((animal) => (animal.id === updated.id ? updated : animal)));
    }
    setEditing(null);
  };

  const act = async (action) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (caught) {
      setError(toErrorState(caught, 'shop.editor.animalError'));
    } finally {
      setBusy(false);
    }
  };

  const move = (index, step) => act(async () => {
    const ids = animals.map((animal) => animal.id);
    [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
    onChange(await reorderBreedingAnimals(ids));
  });

  const remove = (animal) => act(async () => {
    await deleteBreedingAnimal(animal.id);
    onChange(animals.filter((item) => item.id !== animal.id));
    setConfirmingDelete(null);
  });

  return (
    <section className="tool-card shop-editor-animals" aria-labelledby="shop-animals-heading">
      <StepHeading number={3} id="shop-animals-heading">{t('shop.editor.animalsHeading')}</StepHeading>
      <p className="tool-meta">{t('shop.editor.animalsHint')}</p>
      {error && <p className="tool-error" role="alert">{errorText(t, error)}</p>}
      {animals.length === 0 && editing !== 'new' && <p>{t('shop.editor.noAnimals')}</p>}
      {animals.length > 0 && (
        <ul className="tool-list">
          {animals.map((animal, index) => (
            <li key={animal.id} className="shop-editor-animal">
              {editing?.id === animal.id ? (
                <BreedingAnimalForm animal={animal} onSave={save} onCancel={() => setEditing(null)} />
              ) : (
                <>
                  {animal.photoUrl
                    ? <img className="shop-editor-animal-photo" src={animal.photoUrl} alt="" />
                    : <SpeciesTile name={animal.species} className="shop-editor-animal-photo" />}
                  <div className="shop-editor-animal-text">
                    <strong>{animal.name}</strong>
                    <span className="tool-meta">{[animal.species, animal.morph, t(`shop.sex.${animal.sex}`)].filter(Boolean).join(' · ')}</span>
                  </div>
                  {confirmingDelete === animal.id ? (
                    <div className="tool-actions">
                      <span>{t('shop.editor.confirmDelete', { name: animal.name })}</span>
                      <button type="button" className="tool-primary" disabled={busy} onClick={() => remove(animal)}>{t('shop.editor.delete')}</button>
                      <button type="button" disabled={busy} onClick={() => setConfirmingDelete(null)}>{t('shop.editor.cancel')}</button>
                    </div>
                  ) : (
                    <div className="tool-actions">
                      <button type="button" disabled={busy || index === 0} onClick={() => move(index, -1)} aria-label={t('shop.editor.moveUp', { name: animal.name })}>↑</button>
                      <button type="button" disabled={busy || index === animals.length - 1} onClick={() => move(index, 1)} aria-label={t('shop.editor.moveDown', { name: animal.name })}>↓</button>
                      <button type="button" disabled={busy} onClick={() => setEditing(animal)}>{t('shop.editor.edit')}</button>
                      <button type="button" disabled={busy} onClick={() => setConfirmingDelete(animal.id)}>{t('shop.editor.delete')}</button>
                    </div>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      {editing === 'new' ? (
        <BreedingAnimalForm onSave={save} onCancel={() => setEditing(null)} />
      ) : (
        <div className="tool-actions">
          <button type="button" className="tool-primary" disabled={busy || editing !== null} onClick={() => setEditing('new')}>{t('shop.editor.addAnimal')}</button>
        </div>
      )}
    </section>
  );
}
