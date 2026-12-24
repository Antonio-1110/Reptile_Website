import './SectionHeading.css';

// A section's heading, with how many things are in it and an optional link or button at the end.
export default function SectionHeading({ id, title, count, note, children }) {
  return (
    <div className="section-heading">
      <div className="section-heading-text">
        <h2 id={id}>{title}</h2>
        {count > 0 && <span className="section-heading-count" aria-hidden="true">{count}</span>}
        {note && <p>{note}</p>}
      </div>
      {children}
    </div>
  );
}
