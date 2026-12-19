import type { CSSProperties } from "react";
import { Skeleton } from "./ui/skeleton";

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
  const state = unavailable ? "Session data is unavailable." : null;
  const max = Math.max(1, ...totals.map(({ count }) => count));
  return (
    <>
      <section
        className="insight-panel breakdown"
        aria-labelledby="breakdown-heading"
        aria-busy={loading}
      >
        <p className="section-kicker">ALL SESSIONS</p>
        <h2 id="breakdown-heading">Status breakdown</h2>
        {loading ? (
          <ul className="status-bars" aria-hidden="true">
            {totals.map(({ label }) => (
              <li key={label}>
                <Skeleton width="72px" />
                <Skeleton width="16px" />
                <Skeleton className="status-track" height="6px" />
              </li>
            ))}
          </ul>
        ) : state ? (
          <p className="text-ui-muted mt-3.75">{state}</p>
        ) : (
          <ul className="status-bars">
            {totals.map(({ label, count }) => (
              <li key={label}>
                <span>{label}</span>
                <strong>{count}</strong>
                <span className="status-track" aria-hidden="true">
                  <i
                    className={`w-(--progress-width) status-${label.toLowerCase().replaceAll(" ", "-")}`}
                    style={{ "--progress-width": `${(count / max) * 100}%` } as CSSProperties}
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
        aria-busy={loading}
      >
        <p className="section-kicker">NEXT ON THE CALENDAR</p>
        <h2 id="timeline-heading">Upcoming timeline</h2>
        {loading ? (
          <ol aria-hidden="true">
            {[0, 1, 2].map((index) => (
              <li key={index}>
                <span className="skeleton-stack grid gap-1.25 min-w-0">
                  <Skeleton width="40px" />
                  <Skeleton width="28px" height="8px" />
                </span>
                <Skeleton width="100%" height="44px" />
              </li>
            ))}
          </ol>
        ) : state || !upcoming.length ? (
          <p className="text-ui-muted mt-3.75">{state ?? "No upcoming sessions."}</p>
        ) : (
          <ol>
            {upcoming.map((row) => (
              <li key={row.id}>
                <time dateTime={row.startsAt}>
                  {date.format(new Date(row.startsAt))}
                  <small>{time.format(new Date(row.startsAt))}</small>
                </time>
                <button
                  type="button"
                  className="timeline-entry"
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
