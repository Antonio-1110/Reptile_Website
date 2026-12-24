import './PageHero.css';
import SceneArt from '../art/SceneArt';

// The heading of a feature page: what it is, one line on why, what to do first, and its drawing.
// `scene` picks the drawing (components/art/SceneArt), `tone` the colour (components/art/tones.css).
export default function PageHero({ title, lead, scene, tone = 'moss', actions, children, id }) {
  return (
    <header className="page-hero" data-tone={tone}>
      <div className="page-hero-text">
        <h1 id={id}>{title}</h1>
        {lead && <p className="page-hero-lead">{lead}</p>}
        {children}
        {actions && <div className="page-hero-actions">{actions}</div>}
      </div>
      {scene && <SceneArt scene={scene} className="page-hero-art" />}
    </header>
  );
}
