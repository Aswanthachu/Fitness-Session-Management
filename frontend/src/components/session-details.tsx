"use client";

import { useQuery } from "@tanstack/react-query";
import { sessionDetails, type Session } from "../lib/api-client";
import { Skeleton } from "./ui/skeleton";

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

export function SessionDetails({ row }: { row: Session }) {
  const { data: detail, error, isLoading: loading, refetch } = useQuery(sessionDetails(row.id));

  const current = detail ?? row;
  const starts = new Date(current.startsAt);
  const ends = new Date(starts.getTime() + current.durationMinutes * 60_000);
  const lastUpdate = detail?.history.find(({ kind }) => kind !== "Created")?.recordedAt;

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
          <div className="skeleton-stack grid gap-1.25 min-w-0" role="status"><span className="sr-only">Loading history...</span><Skeleton width="55%" /><Skeleton width="78%" /></div>
        ) : error ? (
          <p role="alert">{error.message} <button type="button" className="secondary" onClick={() => void refetch()}>Retry</button></p>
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
                      <dd>{previous !== null && <><span className="muted">{showValue(field, previous)}</span><span className="text-ui-muted"> to </span></>}{showValue(field, next)}</dd>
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
