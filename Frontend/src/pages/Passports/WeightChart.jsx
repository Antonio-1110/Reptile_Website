import { useTranslation } from 'react-i18next';
import { formatDate } from '../../utils/auctionFormat';

const toDate = (iso) => new Date(`${iso}T00:00:00`);

// Weight over time, from the weighed lines of the log. The line is an SVG stretched to the card, and
// the dots and figures are HTML over it, so they keep their size and shape on any screen.
export default function WeightChart({ entries }) {
  const { t, i18n } = useTranslation();
  const points = entries
    .filter((entry) => entry.weight_grams != null)
    .map((entry) => ({ id: entry.id, time: toDate(entry.date).getTime(), date: formatDate(toDate(entry.date), i18n.resolvedLanguage), grams: Number(entry.weight_grams) }))
    .sort((a, b) => a.time - b.time);
  if (points.length < 2) return null;

  const first = points[0];
  const last = points[points.length - 1];
  const low = Math.min(...points.map((point) => point.grams));
  const high = Math.max(...points.map((point) => point.grams));
  const x = (point, index) => (last.time === first.time ? index / (points.length - 1) : (point.time - first.time) / (last.time - first.time)) * 100;
  const y = (point) => (high === low ? 50 : 92 - ((point.grams - low) / (high - low)) * 84);
  const label = t('passportChart.label', { from: first.grams, fromDate: first.date, to: last.grams, toDate: last.date });

  return (
    <figure className="passport-chart">
      <figcaption>{t('passportChart.title')}</figcaption>
      <div className="passport-chart-plot" role="img" aria-label={label}>
        <div className="passport-chart-area">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none">
            <polyline points={points.map((point, index) => `${x(point, index)},${y(point)}`).join(' ')} vectorEffect="non-scaling-stroke" />
          </svg>
          {points.map((point, index) => (
            <span key={point.id} className="passport-chart-dot" style={{ left: `${x(point, index)}%`, top: `${y(point)}%` }} title={`${point.date}: ${point.grams} g`} />
          ))}
          <strong className="passport-chart-value" style={{ left: 0, top: `${y(first)}%` }}>{first.grams} g</strong>
          <strong className="passport-chart-value is-last" style={{ right: 0, top: `${y(last)}%` }}>{last.grams} g</strong>
        </div>
        <div className="passport-chart-dates"><span>{first.date}</span><span>{last.date}</span></div>
      </div>
    </figure>
  );
}
