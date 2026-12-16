const date = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
});
const time = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});

type UpcomingSession = {
  id: string;
  title: string;
  startsAt: string;
  durationMinutes: number;
  trainerName: string;
};
type StatusTotal = { label: string; count: number };

export default function SessionInsights({
  upcoming,
  totals,
  loading,
  unavailable,
  onView,
}: {
  upcoming: UpcomingSession[];
  totals: StatusTotal[];
  loading: boolean;
  unavailable: boolean;
  onView: (id: string) => void;
}) {
  const state = loading
    ? "Loading sessions..."
    : unavailable
      ? "Session data is unavailable."
      : null;
  const max = Math.max(1, ...totals.map(({ count }) => count));
  return (
    <>
      <section
        className="insight-panel breakdown"
        aria-labelledby="breakdown-heading"
      >
        <p className="section-kicker">ALL SESSIONS</p>
        <h2 id="breakdown-heading">Status breakdown</h2>
        {state ? (
          <p className="insight-empty">{state}</p>
        ) : (
          <ul className="status-bars">
            {totals.map(({ label, count }, index) => (
              <li key={label}>
                <span>{label}</span>
                <strong>{count}</strong>
                <span className="status-track" aria-hidden="true">
                  <i
                    className={`chart-tone-${index}`}
                    style={{ width: `${(count / max) * 100}%` }}
                  />
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section
        className="insight-panel timeline"
        aria-labelledby="timeline-heading"
      >
        <p className="section-kicker">NEXT ON THE CALENDAR</p>
        <h2 id="timeline-heading">Upcoming timeline</h2>
        {state || !upcoming.length ? (
          <p className="insight-empty">{state ?? "No upcoming sessions."}</p>
        ) : (
          <ol>
            {upcoming.map((row, index) => (
              <li key={row.id}>
                <time dateTime={row.startsAt}>
                  {date.format(new Date(row.startsAt))}
                  <small>{time.format(new Date(row.startsAt))}</small>
                </time>
                <button
                  type="button"
                  className={`timeline-entry chart-tone-${index % 4}`}
                  onClick={() => onView(row.id)}
                  aria-label={`Open ${row.title} details`}
                >
                  <span>
                    <strong>{row.title}</strong>
                    <small>{row.trainerName}</small>
                  </span>
                  <small>{row.durationMinutes} min</small>
                </button>
              </li>
            ))}
          </ol>
        )}
        <a className="timeline-link" href="#sessions">
          Go to training schedule
        </a>
      </section>
    </>
  );
}
