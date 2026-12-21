type TrendPoint = { date: string; label: string; days: number };

export function TrendChart({ title, points, empty }: {
  title: string; points: TrendPoint[]; empty: string;
}) {
  const max = points.reduce((largest, point) => Math.max(largest, point.days), 1);
  return (
    <div className="trend-chart">
      <h3>{title}</h3>
      {points.length ? (
        <ul className="trend-rows">
          {points.map(({ date, label, days }) => (
            <li key={date}>
              <div className="trend-label"><span>{label}</span><strong>{days} {days === 1 ? 'day' : 'days'}</strong></div>
              <div className="trend-track" aria-hidden="true"><div className="trend-bar" style={{ width: `${100 * days / max}%` }} /></div>
            </li>
          ))}
        </ul>
      ) : <p className="field-hint">{empty}</p>}
    </div>
  );
}
