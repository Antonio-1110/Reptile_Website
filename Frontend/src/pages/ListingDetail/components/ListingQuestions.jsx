import './ListingQuestions.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation } from 'react-router';
import { isLoggedIn } from '../../../api/listingsApi';
import { answerQuestion, askQuestion, deleteQuestion, getQuestions, hideQuestion } from '../../../api/dealsApi';
import { errorText, toErrorState } from '../../../utils/errorState';

// Public questions on a listing: a buyer asks, the seller answers once for everyone who looks later.
// Only answered questions are public; the asker sees their own while they wait, the seller sees all.
// Questions and answers are public text, so the server refuses contact details in them.
export default function ListingQuestions({ listing, category, className = '' }) {
  const { t, i18n } = useTranslation();
  const isOwn = listing.isOwn;
  const location = useLocation();
  const signInPath = `/signin?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`;
  const [questions, setQuestions] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [text, setText] = useState('');
  const [sending, setSending] = useState(false);
  const [formError, setFormError] = useState('');
  const [drafts, setDrafts] = useState({});
  const [rowErrors, setRowErrors] = useState({});

  useEffect(() => {
    let active = true;
    getQuestions(category, listing.id)
      .then((items) => active && setQuestions(items))
      .catch((error) => active && setLoadError(toErrorState(error, 'deals.questions.loadError')));
    return () => { active = false; };
  }, [category, listing.id]);

  const replace = (updated) => setQuestions((items) => items.map((item) => (item.id === updated.id ? updated : item)));

  const ask = async (event) => {
    event.preventDefault();
    setFormError('');
    setSending(true);
    try {
      const created = await askQuestion(category, listing.id, text);
      setQuestions((items) => [...(items || []), created]);
      setText('');
    } catch (error) {
      setFormError(error.message || t('deals.questions.askError'));
    } finally {
      setSending(false);
    }
  };

  const rowAction = async (id, action) => {
    setRowErrors((errors) => ({ ...errors, [id]: '' }));
    try {
      await action();
    } catch (error) {
      setRowErrors((errors) => ({ ...errors, [id]: error.message || t('deals.questions.answerError') }));
    }
  };

  const visible = (questions || []).filter((item) => isOwn || !item.is_hidden);
  const dateFormat = new Intl.DateTimeFormat(i18n.resolvedLanguage === 'zh' ? 'zh-TW' : 'en', { dateStyle: 'medium' });

  return (
    <section id="questions" className={`listing-questions ${className}`}>
      <h2>{t('deals.questions.title')}</h2>
      {loadError && <p role="alert" className="listing-questions-error">{errorText(t, loadError)}</p>}
      {questions === null && !loadError && <p className="listing-questions-muted">{t('deals.loading')}</p>}
      {questions !== null && visible.length === 0 && <p className="listing-questions-muted">{t('deals.questions.empty')}</p>}
      <ul className="listing-questions-list">
        {visible.map((item) => (
          <li key={item.id} className={`listing-questions-item${item.is_hidden ? ' is-hidden' : ''}`}>
            <p className="listing-questions-q"><span aria-hidden="true">Q</span> {item.question}</p>
            <p className="listing-questions-meta">
              {t('deals.questions.askedBy', { name: item.asker, date: dateFormat.format(new Date(item.created_at)) })}
              {item.is_hidden && <> · {t('deals.questions.hidden')}</>}
            </p>
            {item.answer ? (
              <p className="listing-questions-a"><span aria-hidden="true">A</span> {item.answer}</p>
            ) : (
              !isOwn && <p className="listing-questions-muted">{t('deals.questions.waiting')}</p>
            )}
            {isOwn && (
              <div className="listing-questions-owner">
                <label className="sr-only" htmlFor={`answer-${item.id}`}>{t('deals.questions.answerLabel')}</label>
                <textarea
                  id={`answer-${item.id}`}
                  rows={2}
                  maxLength={1000}
                  value={drafts[item.id] ?? item.answer ?? ''}
                  placeholder={t('deals.questions.answerPlaceholder')}
                  onChange={(event) => setDrafts((current) => ({ ...current, [item.id]: event.target.value }))}
                />
                <div className="listing-questions-actions">
                  <button type="button" onClick={() => rowAction(item.id, async () => replace(await answerQuestion(item.id, drafts[item.id] ?? item.answer ?? '')))}>
                    {item.answer ? t('deals.questions.updateAnswer') : t('deals.questions.answer')}
                  </button>
                  <button type="button" className="is-quiet" onClick={() => rowAction(item.id, async () => replace(await hideQuestion(item.id, !item.is_hidden)))}>
                    {item.is_hidden ? t('deals.questions.unhide') : t('deals.questions.hide')}
                  </button>
                </div>
              </div>
            )}
            {!isOwn && item.is_mine && (
              <div className="listing-questions-actions">
                <button type="button" className="is-quiet" onClick={() => rowAction(item.id, async () => {
                  await deleteQuestion(item.id);
                  setQuestions((items) => items.filter((question) => question.id !== item.id));
                })}>
                  {t('deals.questions.delete')}
                </button>
              </div>
            )}
            {rowErrors[item.id] && <p role="alert" className="listing-questions-error">{rowErrors[item.id]}</p>}
          </li>
        ))}
      </ul>
      {!isOwn && (isLoggedIn() ? (
        <form className="listing-questions-form" onSubmit={ask}>
          <label htmlFor="listing-question-text">{t('deals.questions.askLabel')}</label>
          <textarea id="listing-question-text" rows={2} maxLength={500} value={text} onChange={(event) => setText(event.target.value)} required />
          <small>{t('deals.questions.publicHint')}</small>
          {formError && <p role="alert" className="listing-questions-error">{formError}</p>}
          <button type="submit" disabled={sending || text.trim().length < 3}>{sending ? t('auctions.pleaseWait') : t('deals.questions.ask')}</button>
        </form>
      ) : (
        <Link className="listing-questions-signin" to={signInPath}>{t('deals.questions.signIn')}</Link>
      ))}
    </section>
  );
}
