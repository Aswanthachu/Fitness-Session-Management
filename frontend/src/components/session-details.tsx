"use client";

import { useEffect, useState } from "react";
import { Skeleton } from "./ui/skeleton";

type SessionSummary = {
  id: string;
  title: string;
  clientName: string;
  trainerName: string;
  startsAt: string;
  durationMinutes: number;
  status: string;
};
type Change = { field: string; previous: string | number | null; next: string | number | null };
export type SessionDetail = SessionSummary & {
  createdAt: string | null;
  history: {
    id: string;
    kind: "Created" | "Rescheduled" | "StatusChanged" | "Edited";
    recordedAt: string;
    changes: Change[];
  }[];
};

const format = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const labels: Record<string, string> = {
  startsAt: "Scheduled start", status: "Status", title: "Title",
  durationMinutes: "Duration", clientName: "Client", trainerName: "Trainer",
};
const events = { Created: "Session created", Rescheduled: "Session rescheduled", StatusChanged: "Status changed", Edited: "Session edited" };

function showValue(field: string, value: string | number | null) {
  if (value === null) return "Not recorded";
  if (field === "startsAt") return format.format(new Date(value));
  if (field === "durationMinutes") return `${value} min`;
  return String(value);
}

export function SessionDetails({ row, load }: {
  row: SessionSummary;
  load: (id: string, signal: AbortSignal) => Promise<SessionDetail>;
}) {
  const [detail, setDetail] = useState<SessionDetail>();
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    load(row.id, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setDetail(data); })
      .catch((failure) => {
        if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Could not load session history.");
      });
    return () => controller.abort();
  }, [attempt, load, row.id]);

  const current = detail ?? row;
  const starts = new Date(current.startsAt);
  const ends = new Date(starts.getTime() + current.durationMinutes * 60_000);
  const lastUpdate = detail?.history.find(({ kind }) => kind !== "Created")?.recordedAt;
  const loading = !detail && !error;

  return (
    <>
      <p className="section-kicker">CURRENT SCHEDULE</p>
      <dl className="details session-facts">
        <dt>Title</dt><dd>{current.title}</dd>
        <dt>Client</dt><dd>{current.clientName}</dd>
        <dt>Trainer</dt><dd>{current.trainerName}</dd>
        <dt>Scheduled start</dt><dd><time dateTime={starts.toISOString()}>{format.format(starts)}</time></dd>
        <dt>Scheduled end</dt><dd><time dateTime={ends.toISOString()}>{format.format(ends)}</time></dd>
        <dt>Duration</dt><dd>{current.durationMinutes} min</dd>
        <dt>Current status</dt><dd>{current.status}</dd>
        {detail && <><dt>Created</dt><dd>{detail.createdAt ? format.format(new Date(detail.createdAt)) : "Not recorded"}</dd></>}
        {lastUpdate && <><dt>Last change</dt><dd>{format.format(new Date(lastUpdate))}</dd></>}
      </dl>
      <section className="session-history" aria-labelledby="session-history-title" aria-busy={loading}>
        <h3 id="session-history-title">Activity history</h3>
        <p>Dates and times are shown in your local time zone.</p>
        {loading ? (
          <div className="skeleton-stack" role="status"><span className="sr-only">Loading history...</span><Skeleton width="55%" /><Skeleton width="78%" /></div>
        ) : error ? (
          <p role="alert">{error} <button type="button" className="secondary" onClick={() => { setError(""); setAttempt((n) => n + 1); }}>Retry</button></p>
        ) : detail?.history.length ? (
          <ol>
            {detail.history.map((event) => (
              <li key={event.id}>
                <strong>{events[event.kind]}</strong>
                <time dateTime={event.recordedAt}>{format.format(new Date(event.recordedAt))}</time>
                <dl>
                  {event.changes.map(({ field, previous, next }) => (
                    <div key={field}>
                      <dt>{labels[field] ?? field}</dt>
                      <dd>{previous !== null && <><span className="muted">{showValue(field, previous)}</span><span className="history-arrow"> to </span></>}{showValue(field, next)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ol>
        ) : <p>No changes have been recorded yet.</p>}
      </section>
    </>
  );
}
