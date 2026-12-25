import './EmptyState.css';
import ReptileArt from '../art/ReptileArt';
import SceneArt from '../art/SceneArt';

// The one look for "nothing here" and "couldn't load" panels: what happened, then what to do next.
// `scene` uses a page's own drawing (SceneArt) and `art` one reptile (ReptileArt); `icon` replaces both.
// `tone="error"` also announces the message to screen readers. `titleAs` makes the title a heading
// when the panel is the whole page (the not-found page).
export default function EmptyState({ icon, art = 'gecko', scene, color = 'moss', title, titleAs = 'p', children, actions, tone = 'empty' }) {
  return (
    <div className={`empty-state empty-state--${tone}`} role={tone === 'error' ? 'alert' : undefined}>
      <span className={`empty-state-art${scene ? ' empty-state-art--scene' : ''}`} data-tone={tone === 'error' ? 'clay' : color} aria-hidden="true">
        {icon ? <span className="empty-state-icon">{icon}</span> : scene ? <SceneArt scene={scene} /> : <ReptileArt kind={tone === 'error' ? 'turtle' : art} />}
      </span>
      {title && (titleAs === 'h1' ? <h1 className="empty-state-title">{title}</h1> : <p className="empty-state-title">{title}</p>)}
      {children && <p className="empty-state-text">{children}</p>}
      {actions && <div className="empty-state-actions">{actions}</div>}
    </div>
  );
}
