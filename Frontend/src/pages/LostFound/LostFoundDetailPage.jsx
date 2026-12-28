import '../Tools/ToolPage.css';
import './LostFound.css';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate } from 'react-router';
import { isLoggedIn } from '../../api/authApi';
import {
  deleteLostFound, getLostFound, getLostFoundReplies, replyLostFound, reportLostFound, setLostFoundPhoto,
  shareLostFoundContact, updateLostFound,
} from '../../api/keeperToolsApi';
import { SpeciesTile } from '../../components/art/ReptileArt';
import ContactFacts from '../../components/keeping/ContactFacts';
import ReportDialog from '../../components/trust/ReportDialog';
import BackLink from '../../components/ui/BackLink';
import EmptyState from '../../components/ui/EmptyState';
import SectionHeading from '../../components/ui/SectionHeading';
import { getLocationKey, getLocationLabel } from '../../constants/locations';
import { getSpeciesLabel } from '../../constants/species';
import usePageMeta from '../../hooks/usePageMeta';
import { formatDate } from '../../utils/auctionFormat';
import { errorText, toErrorState } from '../../utils/errorState';

function ReplyForm({ post, onSent }) {
  const { t } = useTranslation();
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');

  const submit = async (event) => {
    event.preventDefault();
    if (!message.trim()) {
      setError(t('lostFound.messageRequired'));
      return;
    }
    setSending(true);
    setError('');
    try {
      await replyLostFound(post.id, message);
      onSent(message.trim());
    } catch (caught) {
      setError(caught.message);
      setSending(false);
    }
  };

  return (
    <form className="tool-card tool-form" onSubmit={submit} noValidate>
      <h2>{post.kind === 'lost' ? t('lostFound.replyLost') : t('lostFound.replyFound')}</h2>
      <label>
        {t('lostFound.message')}
        <textarea rows={4} maxLength={1000} value={message} onChange={(event) => setMessage(event.target.value)} placeholder={t('lostFound.messagePlaceholder')} />
      </label>
      <p className="tool-meta">{t('lostFound.replyPrivacy')}</p>
      {error && <p className="tool-error" role="alert">{error}</p>}
      <div className="tool-actions">
        <button type="submit" className="tool-primary" disabled={sending}>{sending ? t('passports.saving') : t('lostFound.send')}</button>
      </div>
    </form>
  );
}

function Replies({ post }) {
  const { t, i18n } = useTranslation();
  const [replies, setReplies] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => { getLostFoundReplies(post.id).then(setReplies).catch((caught) => { setError(caught.message); setReplies([]); }); }, [post.id]);

  const share = async (reply) => {
    setError('');
    try {
      const updated = await shareLostFoundContact(post.id, reply.id);
      setReplies((current) => current.map((item) => (item.id === reply.id ? updated : item)));
    } catch (caught) {
      setError(caught.message);
    }
  };

  if (replies === null) return <p className="tool-meta" role="status">{t('sellerTools.loading')}</p>;
  return (
    <section aria-labelledby="lost-found-replies">
      <SectionHeading id="lost-found-replies" title={t('lostFound.repliesTitle')} count={replies.length} />
      {error && <p className="tool-error" role="alert">{error}</p>}
      {replies.length === 0 ? <p className="tool-meta">{t('lostFound.noReplies')}</p> : (
        <ul className="lost-found-replies">
          {replies.map((reply) => (
            <li key={reply.id} className="tool-card">
              <div className="tool-meta"><strong>@{reply.username}</strong><span>{formatDate(new Date(reply.createdAt), i18n.resolvedLanguage)}</span></div>
              <p className="lost-found-text">{reply.message}</p>
              {reply.contactShared ? (
                <>
                  <p className="tool-success">{t('lostFound.swapped')}</p>
                  <ContactFacts contact={reply.contact} />
                </>
              ) : (
                <div className="tool-actions">
                  <button type="button" onClick={() => share(reply)}>{t('lostFound.share')}</button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="tool-meta">{t('lostFound.shareHint')}</p>
    </section>
  );
}

export default function LostFoundDetailPage({ postId }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const location = useLocation();
  const signedIn = isLoggedIn();
  const [post, setPost] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [reporting, setReporting] = useState(false);
  const [reportMessage, setReportMessage] = useState('');
  usePageMeta(post ? post.animal : t('lostFound.title'), post?.description);

  useEffect(() => {
    setPost(null);
    setError(null);
    getLostFound(postId).then(setPost).catch((caught) => setError(toErrorState(caught, 'lostFound.loadError')));
  }, [postId]);

  const act = async (work) => {
    setBusy(true);
    setActionError('');
    try {
      await work();
    } catch (caught) {
      setActionError(caught.message);
    } finally {
      setBusy(false);
    }
  };

  const setStatus = (status) => act(async () => setPost(await updateLostFound(post.id, { status })));
  const remove = () => act(async () => {
    if (!window.confirm(t('lostFound.deleteConfirm'))) return;
    await deleteLostFound(post.id);
    navigate('/lost-found');
  });
  const uploadPhoto = (file) => file && act(async () => setPost(await setLostFoundPhoto(post.id, file)));
  const submitReport = async (report) => {
    const result = await reportLostFound(post.id, report);
    setReporting(false);
    setReportMessage(result.detail);
  };

  if (error) {
    return (
      <div className="tool-page"><div className="tool-page-inner">
        <BackLink to="/lost-found">{t('lostFound.back')}</BackLink>
        <EmptyState tone="error" title={errorText(t, error)} actions={<Link className="empty-state-primary" to="/lost-found">{t('lostFound.back')}</Link>} />
      </div></div>
    );
  }
  if (!post) return <div className="tool-page"><div className="tool-page-inner"><p className="tool-meta" role="status">{t('sellerTools.loading')}</p></div></div>;

  const language = i18n.resolvedLanguage;
  const tone = post.kind === 'lost' ? 'clay' : 'teal';
  const city = getLocationLabel(t, getLocationKey(post.city) || post.city);
  const open = post.status === 'open';

  return (
    <div className="tool-page">
      <div className="tool-page-inner">
        <BackLink to="/lost-found">{t('lostFound.back')}</BackLink>
        <div className="tool-split">
          <div className="tool-stack">
            <article className="tool-card lost-found-sheet" data-tone={tone}>
              <div className="lost-found-sheet-picture">
                {post.photo ? <img src={post.photo} alt={post.animal} /> : <SpeciesTile name={post.speciesName} />}
              </div>
              <div className="tool-stack">
                <div className="lost-found-badges">
                  <span className="tool-badge" data-tone={tone}>{t(`lostFound.kind.${post.kind}`)}</span>
                  {!open && <span className="tool-badge" data-tone="moss">{t(`lostFound.status.${post.status}`)}</span>}
                </div>
                <h1>{post.animal}</h1>
                <dl className="tool-facts">
                  {post.speciesName && <div><dt>{t('lostFound.species')}</dt><dd>{getSpeciesLabel(t, post.speciesName)}</dd></div>}
                  <div><dt>{t('lostFound.where')}</dt><dd>{post.area ? t('lostFound.cityArea', { city, area: post.area }) : city}</dd></div>
                  <div><dt>{post.kind === 'lost' ? t('lostFound.dateLost') : t('lostFound.dateFound')}</dt><dd>{formatDate(new Date(`${post.happenedOn}T00:00:00`), language)}</dd></div>
                  <div><dt>{t('lostFound.postedBy')}</dt><dd>@{post.poster}</dd></div>
                </dl>
                {post.description && <p className="lost-found-text">{post.description}</p>}
              </div>
            </article>
            {post.isMine && <Replies post={post} />}
          </div>

          <aside className="tool-stack">
            {post.isMine && (
              <section className="tool-card">
                <h2>{t('lostFound.manage')}</h2>
                <div className="tool-actions">
                  {open ? (
                    <>
                      <button type="button" className="tool-primary" disabled={busy} onClick={() => setStatus('reunited')}>{t('lostFound.markReunited')}</button>
                      <button type="button" disabled={busy} onClick={() => setStatus('closed')}>{t('lostFound.close')}</button>
                    </>
                  ) : <button type="button" disabled={busy} onClick={() => setStatus('open')}>{t('lostFound.reopen')}</button>}
                  <button type="button" disabled={busy} onClick={remove}>{t('lostFound.delete')}</button>
                </div>
                <label className="lost-found-photo">
                  {post.photo ? t('lostFound.changePhoto') : t('lostFound.addPhoto')}
                  <input type="file" accept="image/*" disabled={busy} onChange={(event) => uploadPhoto(event.target.files?.[0])} />
                </label>
                {actionError && <p className="tool-error" role="alert">{actionError}</p>}
              </section>
            )}

            {!post.isMine && open && (
              post.myReply ? (
                <section className="tool-card">
                  <h2>{t('lostFound.yourReply')}</h2>
                  <p className="lost-found-text">{post.myReply.message}</p>
                  {post.myReply.contact ? (
                    <>
                      <p className="tool-success">{t('lostFound.theyShared')}</p>
                      <ContactFacts contact={post.myReply.contact} />
                    </>
                  ) : <p className="tool-meta">{t('lostFound.waitingShare')}</p>}
                </section>
              ) : signedIn ? (
                <ReplyForm post={post} onSent={(message) => setPost({ ...post, myReply: { message, contact: null } })} />
              ) : (
                <section className="tool-card">
                  <h2>{post.kind === 'lost' ? t('lostFound.replyLost') : t('lostFound.replyFound')}</h2>
                  <p className="tool-meta">{t('lostFound.replyPrivacy')}</p>
                  <div className="tool-actions"><Link className="tool-primary" to={`/signin?next=${encodeURIComponent(location.pathname)}`}>{t('lostFound.signInToReply')}</Link></div>
                </section>
              )
            )}

            {!post.isMine && signedIn && (
              <div className="tool-actions">
                <button type="button" onClick={() => setReporting(true)}>{t('lostFound.report')}</button>
              </div>
            )}
            {reportMessage && <p className="tool-success" role="status">{reportMessage}</p>}
          </aside>
        </div>
        {reporting && <ReportDialog title={t('lostFound.reportTitle', { animal: post.animal })} onSubmit={submitReport} onClose={() => setReporting(false)} />}
      </div>
    </div>
  );
}
