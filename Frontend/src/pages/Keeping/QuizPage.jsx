import '../Tools/ToolPage.css';
import './Keeping.css';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router';
import { takeQuiz } from '../../api/keeperToolsApi';
import { SpeciesTile } from '../../components/art/ReptileArt';
import { speciesTone } from '../../components/art/speciesArt';
import EmptyState from '../../components/ui/EmptyState';
import PageHero from '../../components/ui/PageHero';
import SectionHeading from '../../components/ui/SectionHeading';
import { getSpeciesLabel } from '../../constants/species';
import usePageMeta from '../../hooks/usePageMeta';
import { formatMoney } from '../../utils/auctionFormat';
import { buildMarketplaceUrl } from '../../utils/marketplaceSearch';

// Each question and its answers, in order. One answer each, except foods (any number).
const QUESTIONS = [
  ['experience', ['none', 'some', 'lots']],
  ['space', ['small', 'medium', 'large']],
  ['budget', ['low', 'mid', 'high']],
  ['handling', ['often', 'sometimes', 'watch']],
  ['active', ['day', 'night', 'any']],
  ['years', ['short', 'medium', 'long']],
];
const FOODS = ['insects', 'rodents', 'plants'];

const range = (low, high, language) => `${formatMoney(low, 'TWD', language)} – ${formatMoney(high, 'TWD', language)}`;

function Match({ match, rank }) {
  const { t, i18n } = useTranslation();
  const language = i18n.resolvedLanguage;
  const name = getSpeciesLabel(t, match.speciesName);
  return (
    <li className="tool-card quiz-match" data-tone={speciesTone(match.speciesName)}>
      <div className="quiz-match-top">
        <SpeciesTile name={match.speciesName} />
        <div>
          <span className="tool-badge" data-tone={speciesTone(match.speciesName)}>{rank === 0 ? t('quiz.bestMatch') : t('quiz.goodMatch')}</span>
          <h3>{name}</h3>
          <p className="tool-meta">{t(`quiz.levels.${match.level}`)}</p>
        </div>
      </div>
      {match.note && <p>{match.note}</p>}
      <ul className="quiz-reasons">
        {match.reasons.map((reason) => <li key={reason} className={reason === 'overBudget' || reason === 'livesLong' ? 'is-warning' : ''}>{t(`quiz.reasons.${reason}`)}</li>)}
      </ul>
      <dl className="tool-facts">
        <div><dt>{t('quiz.setup')}</dt><dd>{range(match.setupLow, match.setupHigh, language)}</dd></div>
        <div><dt>{t('quiz.foodYear')}</dt><dd>{range(match.foodPerYearLow, match.foodPerYearHigh, language)}</dd></div>
        <div><dt>{t('quiz.lifespan')}</dt><dd>{t('quiz.years', { count: match.lifespanYears })}</dd></div>
        <div><dt>{t('quiz.length')}</dt><dd>{t('quiz.cm', { count: match.adultLengthCm })}</dd></div>
      </dl>
      <div className="tool-actions">
        <Link className="tool-primary" to={buildMarketplaceUrl('', [{ type: 'species', value: match.speciesName }])}>
          {match.forSale > 0 ? t('quiz.seeForSale', { count: match.forSale }) : t('quiz.browse')}
        </Link>
        <Link to={`/species/${match.species}`}>{t('quiz.careSheet')}</Link>
      </div>
    </li>
  );
}

// "Which reptile suits me?": six quick questions and the foods the keeper is happy to handle, then
// the species that fit, with what a first setup and a year of food cost.
export default function QuizPage() {
  const { t } = useTranslation();
  usePageMeta(t('quiz.title'), t('quiz.lead'));
  const [answers, setAnswers] = useState({ foods: [...FOODS] });
  const [results, setResults] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const complete = QUESTIONS.every(([key]) => answers[key]);
  const toggleFood = (food) => setAnswers((current) => ({
    ...current,
    foods: current.foods.includes(food) ? current.foods.filter((item) => item !== food) : [...current.foods, food],
  }));

  const submit = async (event) => {
    event.preventDefault();
    if (!complete) {
      setError(t('quiz.answerAll'));
      return;
    }
    setBusy(true);
    setError('');
    try {
      const payload = await takeQuiz(answers);
      setResults(payload.results);
      requestAnimationFrame(() => document.getElementById('quiz-results')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    } catch (caught) {
      setError(caught.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <PageHero title={t('quiz.title')} lead={t('quiz.lead')} scene="home" tone="moss" />

        <form className="quiz-form" onSubmit={submit} noValidate>
          {QUESTIONS.map(([key, options], index) => (
            <fieldset key={key} className="tool-card quiz-question">
              <legend><span className="quiz-number">{index + 1}</span>{t(`quiz.questions.${key}`)}</legend>
              <div className="quiz-options">
                {options.map((option) => (
                  <label key={option} className={`quiz-option${answers[key] === option ? ' is-chosen' : ''}`}>
                    <input
                      type="radio"
                      name={key}
                      value={option}
                      checked={answers[key] === option}
                      onChange={() => setAnswers((current) => ({ ...current, [key]: option }))}
                    />
                    <span>{t(`quiz.answers.${key}.${option}`)}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          ))}
          <fieldset className="tool-card quiz-question">
            <legend><span className="quiz-number">{QUESTIONS.length + 1}</span>{t('quiz.questions.foods')}</legend>
            <div className="quiz-options">
              {FOODS.map((food) => (
                <label key={food} className={`quiz-option${answers.foods.includes(food) ? ' is-chosen' : ''}`}>
                  <input type="checkbox" checked={answers.foods.includes(food)} onChange={() => toggleFood(food)} />
                  <span>{t(`quiz.answers.foods.${food}`)}</span>
                </label>
              ))}
            </div>
          </fieldset>
          {error && <p className="tool-error" role="alert">{error}</p>}
          <div className="tool-actions">
            <button type="submit" className="tool-primary" disabled={busy}>{busy ? t('quiz.finding') : t('quiz.submit')}</button>
          </div>
        </form>

        {results && (
          <section aria-labelledby="quiz-results">
            <SectionHeading id="quiz-results" title={t('quiz.resultsTitle')} note={t('quiz.resultsNote')} />
            {results.length === 0 ? (
              <EmptyState art="gecko" title={t('quiz.noMatches')}>{t('quiz.noMatchesHint')}</EmptyState>
            ) : (
              <ul className="tool-list" aria-live="polite">
                {results.map((match, index) => <Match key={match.species} match={match} rank={index} />)}
              </ul>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
