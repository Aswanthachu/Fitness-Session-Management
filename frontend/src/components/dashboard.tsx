"use client";

import Link from "next/link";
import { trainerRequest, type Trainer } from "../lib/trainers";
import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowDownUp,
  ArrowUp,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  Dumbbell,
  Eye,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import SessionInsights from "./session-insights";
import { ScheduleDatePicker } from "./schedule-date-picker";
import { ScheduleSkeleton } from "./schedule-skeleton";
import { SessionDetails, type SessionDetail } from "./session-details";
import { SessionDateTime } from "./session-date-time";
import { WorkspaceSidebar } from "./workspace-sidebar";
import { Skeleton } from "./ui/skeleton";
import { Select } from "./ui/select";

const statuses = [
  "Scheduled",
  "In Progress",
  "Completed",
  "Cancelled",
] as const;
type Status = (typeof statuses)[number];
type SessionInput = {
  title: string;
  clientName: string;
  trainerId: string;
  startsAt: string;
  durationMinutes: number;
  status: Status;
};
type Session = SessionInput & { id: string; trainerName: string };
const sortColumns = [
  { key: "title", label: "Session / Client", short: "Session" },
  { key: "trainerName", label: "Trainer", short: "Trainer" },
  { key: "startsAt", label: "Date and time", short: "Date" },
  { key: "durationMinutes", label: "Duration", short: "Duration" },
  { key: "status", label: "Status", short: "Status" },
] as const;
type SortKey = (typeof sortColumns)[number]["key"];
type Direction = "ascending" | "descending";
const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });
const sortOptions = sortColumns.flatMap(({ key, short }) =>
  (["ascending", "descending"] as const).map((direction) => ({
    key,
    direction,
    value: `${key}:${direction}`,
    label: `${short}: ${key === "startsAt"
      ? direction === "ascending" ? "earliest first" : "latest first"
      : key === "durationMinutes"
        ? direction === "ascending" ? "shortest first" : "longest first"
        : direction === "ascending" ? "A to Z" : "Z to A"}`,
  })),
);
function compareSessions(a: Session, b: Session, key: SortKey) {
  if (key === "durationMinutes") return a.durationMinutes - b.durationMinutes;
  if (key === "startsAt") return Date.parse(a.startsAt) - Date.parse(b.startsAt);
  return collator.compare(a[key], b[key]) ||
    (key === "title" ? collator.compare(a.clientName, b.clientName) : 0);
}
type Modal =
  | { mode: "create"; row?: undefined }
  | { mode: "edit" | "view" | "delete"; row: Session };
type DialogProps = Modal & {
  busy: boolean;
  error: string;
  close: () => void;
  submit: (input?: SessionInput) => void;
};
const errorText = (error: unknown) =>
  error instanceof Error ? error.message : "The request failed. Try again.";
const pageSize = 6;
const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });
const timeFormat = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});
const defaults: SessionInput = {
  title: "",
  clientName: "",
  trainerId: "",
  startsAt: "",
  durationMinutes: 45,
  status: "Scheduled",
};
const statusClass = (status: Status) =>
  status.toLowerCase().replaceAll(" ", "-");
const initials = (name: string) =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word[0])
    .join("")
    .toUpperCase();

async function request(
  path: string,
  method: string,
  body?: SessionInput | { status: Status },
  signal?: AbortSignal,
) {
  const response = await fetch(`/api/sessions${path}`, {
    method,
    signal,
    headers: {
      "X-Formline-Request": "1",
      ...(body !== undefined && { "Content-Type": "application/json" }),
    },
    ...(body !== undefined && {
      body: JSON.stringify(body),
    }),
  });
  if (!response.ok) {
    if (response.status === 401)
      window.dispatchEvent(new Event("formline:unauthorized"));
    const result = await response.json();
    const detail = result.error?.details?.[0];
    throw new Error(
      detail?.field
        ? `${detail.field}: ${detail.message}`
        : result.error?.message || "The request failed. Try again.",
    );
  }
  return response;
}

async function api<T>(...args: Parameters<typeof request>): Promise<T> {
  const response = await request(...args);
  const result = await response.json();
  return result.data;
}

function loadSessionDetails(id: string, signal: AbortSignal) {
  return api<SessionDetail>(`/${id}`, "GET", undefined, signal);
}

function formatLocalInput(value: string) {
  const instant = new Date(value);
  return new Date(instant.getTime() - instant.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function Dialog({ mode, row, busy, error, close, submit }: DialogProps) {
  const [element, setDialogElement] = useState<HTMLDialogElement | null>(null);
  const [draft, setDraft] = useState<SessionInput>();
  const [missingDate, setMissingDate] = useState(false);
  const [trainers, setTrainers] = useState<Trainer[]>();
  const [trainerError, setTrainerError] = useState("");
  const needsTrainer = mode === "create" || mode === "edit";
  useEffect(() => {
    if (!needsTrainer) return;
    const controller = new AbortController();
    trainerRequest<Trainer[]>("GET", undefined, undefined, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setTrainers(result); })
      .catch(() => { if (!controller.signal.aborted) setTrainerError("Could not load trainers. Close this form and try again."); });
    return () => controller.abort();
  }, [needsTrainer]);
  const cancelButton = useRef<HTMLButtonElement>(null);
  const submitButton = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!element) return;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, [element]);
  useEffect(() => {
    if (draft || mode === "delete") cancelButton.current?.focus();
  }, [element, draft, mode]);

  function backToEdit() {
    setDraft(undefined);
    submitButton.current?.focus();
  }

  const edit = mode === "edit";
  const fields = edit
    ? { ...row, startsAt: formatLocalInput(row.startsAt) }
    : defaults;
  const trainerOptions = (trainers ?? []).map(({ id, name }) => ({ value: id, label: name }));
  if (trainers && edit && !trainerOptions.some(({ value }) => value === row.trainerId)) {
    trainerOptions.unshift({ value: row.trainerId, label: `${row.trainerName} (archived)` });
  }
  const heading = {
    create: "New session",
    edit: draft ? "Confirm changes" : "Edit session",
    view: "Session details",
    delete: "Delete session",
  }[mode];
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "delete") return submit();
    if (draft) return submit(draft);
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "");
    const sessionDate = value("sessionDate");
    const sessionTime = value("sessionTime");
    if (!sessionDate) {
      setMissingDate(true);
      element?.querySelector<HTMLButtonElement>(".session-date-trigger")?.focus();
      return;
    }
    if (!sessionTime) return;
    const startsAt = `${sessionDate}T${sessionTime}`;
    const instant =
      edit && startsAt === fields.startsAt
        ? new Date(row.startsAt)
        : new Date(startsAt);
    const status = statuses.find((option) => option === value("status"));
    const trainerId = value("trainerId");
    if (!status || !trainerId) return;
    const input = {
      title: value("title"),
      clientName: value("clientName"),
      trainerId,
      startsAt: Number.isFinite(instant.getTime()) ? instant.toISOString() : "",
      durationMinutes: Number(value("durationMinutes")),
      status,
    };
    if (edit) setDraft(input);
    else submit(input);
  }
  return (
    <dialog
      ref={setDialogElement}
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (busy) return;
        if (draft) backToEdit();
        else close();
      }}
    >
      <div className="dialog-head">
        <h2 id="dialog-title">{heading}</h2>
        <button
          className="icon-button"
          type="button"
          aria-label="Close"
          disabled={busy}
          onClick={close}
        >
          <X size={19} />
        </button>
      </div>
      {mode === "view" ? (
        <SessionDetails row={row} load={loadSessionDetails} />
      ) : (
        <form onSubmit={handleSubmit}>
          {mode === "delete" ? (
            <p className="muted">
              Delete <strong>{row.title}</strong>? This action cannot be undone.
            </p>
          ) : (
            <div className="form-grid" hidden={Boolean(draft)}>
              <label className="wide">
                Session title
                <input
                  name="title"
                  defaultValue={fields.title}
                  required
                  maxLength={120}
                  placeholder="e.g. Strength foundations"
                />
              </label>
              <label>
                Client name
                <input
                  name="clientName"
                  defaultValue={fields.clientName}
                  required
                  maxLength={120}
                />
              </label>
              <div className="form-field">
                <span>Trainer</span>
                <Select
                  label="Trainer"
                  name="trainerId"
                  defaultValue={fields.trainerId}
                  options={trainerOptions}
                  placeholder={trainers ? "Select a trainer" : "Loading trainers..."}
                  disabled={!trainerOptions.length}
                  required
                  container={element}
                />
                {trainers?.length === 0 && <Link href="/trainers" className="timeline-link">Add a trainer first</Link>}
                {trainerError && <p role="alert">{trainerError}</p>}
              </div>
              <SessionDateTime
                initial={fields.startsAt}
                container={element}
                missingDate={missingDate}
                onDateChange={() => setMissingDate(false)}
              />
              <label>
                Duration (min)
                <input
                  name="durationMinutes"
                  type="number"
                  min={1}
                  max={1440}
                  defaultValue={fields.durationMinutes}
                  required
                />
              </label>
              <div className="form-field">
                <span>Status</span>
                <Select
                  label="Status"
                  name="status"
                  defaultValue={fields.status}
                  options={statuses}
                  container={element}
                />
              </div>
            </div>
          )}
          {draft && (
            <p className="muted">
              Save the changes to <strong>{draft.title}</strong>?
            </p>
          )}
          {error && (
            <p className="alert" role="alert">
              {error}
            </p>
          )}
          <div className="dialog-actions">
            <button
              type="button"
              className="secondary"
              ref={cancelButton}
              disabled={busy}
              onClick={draft ? backToEdit : close}
            >
              {draft ? "Back to editing" : "Cancel"}
            </button>
            <button
              ref={submitButton}
              className={mode === "delete" ? "danger" : "primary"}
              disabled={busy || (needsTrainer && !trainerOptions.length)}
            >
              {busy
                ? "Saving..."
                : mode === "delete"
                  ? "Confirm delete"
                  : draft
                    ? "Confirm save"
                    : edit
                      ? "Save changes"
                      : "Create session"}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}

export default function Dashboard({
  canWrite = true,
  onSignOut,
}: {
  canWrite?: boolean;
  onSignOut?: () => Promise<void>;
}) {
  const [rows, setRows] = useState<Session[]>([]);
  const [now, setNow] = useState(0);
  const [loading, setLoading] = useState(true);
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("All statuses");
  const [selectedDate, setSelectedDate] = useState<Date>();
  const [page, setPage] = useState(1);
  const [sort, setSort] = useState<{ key: SortKey; direction: Direction }>({ key: "startsAt", direction: "ascending" });
  const [dialog, setDialog] = useState<Modal | null>(null);
  const [pending, setPending] = useState(false);
  const [changing, setChanging] = useState<string | null>(null);
  const [formError, setFormError] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    api<Session[]>("", "GET", undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setRows(result);
          setLoading(false);
        }
      })
      .catch((failure) => {
        if (!controller.signal.aborted) {
          setError(failure.message);
          setLoading(false);
        }
      });
    return () => controller.abort();
  }, [reload]);
  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, 30_000);
    return () => clearInterval(timer);
  }, []);

  const needle = query.trim().toLowerCase();
  const dateKey =
    selectedDate && formatLocalInput(selectedDate.toISOString()).slice(0, 10);
  const matched: Session[] = [];
  let upcoming = 0;
  const nextSessions: Session[] = [];
  const statusCounts = {
    Scheduled: 0,
    "In Progress": 0,
    Completed: 0,
    Cancelled: 0,
  };
  for (const row of rows) {
    statusCounts[row.status]++;
    if (row.status === "Scheduled" && now && Date.parse(row.startsAt) >= now) {
      upcoming++;
      if (nextSessions.length < 5) nextSessions.push(row);
    }
    if (
      (filter === "All statuses" || filter === row.status) &&
      (!dateKey || formatLocalInput(row.startsAt).slice(0, 10) === dateKey) &&
      (!needle ||
        [row.title, row.clientName, row.trainerName].some((value) =>
          value.toLowerCase().includes(needle),
        ))
    )
      matched.push(row);
  }
  const multiplier = sort.direction === "ascending" ? 1 : -1;
  matched.sort((a, b) =>
    multiplier * compareSessions(a, b, sort.key) ||
    compareSessions(a, b, "startsAt") || a.id.localeCompare(b.id),
  );
  const pages = Math.max(1, Math.ceil(matched.length / pageSize));
  const activePage = Math.min(page, pages);
  const start = (activePage - 1) * pageSize;
  const visible = matched.slice(start, start + pageSize);
  const busy = loading || pending || changing !== null;

  function changeSort(key: SortKey, direction: Direction) {
    setSort({ key, direction });
    setPage(1);
  }

  function show(modal: Modal) {
    if (modal.mode !== "view" && !canWrite) return;
    setFormError("");
    setNotice("");
    setDialog(modal);
  }
  function put(row: Session) {
    setRows((previous) =>
      [...previous.filter((entry) => entry.id !== row.id), row].sort(
        (a, b) =>
          a.startsAt.localeCompare(b.startsAt) || a.id.localeCompare(b.id),
      ),
    );
  }
  async function submit(input?: SessionInput) {
    if (!canWrite || busy || !dialog || dialog.mode === "view") return;
    setPending(true);
    setFormError("");
    try {
      const { mode, row } = dialog;
      if (mode === "delete") {
        await request(`/${row.id}`, "DELETE");
        setRows((previous) => previous.filter((entry) => entry.id !== row.id));
        setNotice("Session deleted.");
      } else if (input) {
        put(
          mode === "create"
            ? await api<Session>("", "POST", input)
            : await api<Session>(`/${row.id}`, "PUT", input),
        );
        setNotice(mode === "create" ? "Session created." : "Session updated.");
      }
      setDialog(null);
    } catch (failure) {
      setFormError(errorText(failure));
    } finally {
      setPending(false);
    }
  }
  async function changeStatus(row: Session, value: string) {
    const status = statuses.find((option) => option === value);
    if (!canWrite || busy || !status) return;
    setChanging(row.id);
    setError("");
    setNotice("");
    try {
      put(await api<Session>(`/${row.id}/status`, "PATCH", { status }));
      setNotice("Status updated.");
    } catch (failure) {
      setError(errorText(failure));
    } finally {
      setChanging(null);
    }
  }

  const metrics = [
    {
      title: "Total sessions",
      value: rows.length,
      hint: "All sessions in your schedule",
      icon: CalendarDays,
      tone: "total",
    },
    {
      title: "Upcoming",
      value: upcoming,
      hint: "Scheduled from now onward",
      icon: Clock3,
      tone: "upcoming",
    },
    {
      title: "Completed",
      value: statusCounts.Completed,
      hint: "Training sessions finished",
      icon: Check,
      tone: "completed",
    },
  ];

  return (
    <div className="shell">
      <WorkspaceSidebar
        section="overview"
        canWrite={canWrite}
        onSignOut={onSignOut && (() => {
          setError("");
          void onSignOut().catch(() => setError("Could not sign out. Try again."));
        })}
      />
      <main id="overview">
        <div className="topline">
          <span>
            Workspace <ChevronRight size={13} /> <strong>Overview</strong>
          </span>
          <ScheduleDatePicker
            value={selectedDate}
            onChange={(date) => {
              setSelectedDate(date);
              setPage(1);
            }}
          />
        </div>
        <header className="hero">
          <div className="hero-content">
            <p className="eyebrow">
              <span /> TRAINING OPERATIONS
            </p>
            <h1 className="sr-only">Dashboard</h1>
            <p>Schedule training, manage bookings, and track each session.</p>
            <button
              className="primary hero-button"
              onClick={() => show({ mode: "create" })}
              hidden={!canWrite}
              disabled={busy || loading}
            >
              <Plus size={18} /> New session
            </button>
          </div>
        </header>
        {loading && (
          <p className="sr-only" role="status">Loading sessions...</p>
        )}
        <div className="overview-grid">
          <section
            className="metrics"
            aria-label="Session totals"
            aria-busy={loading}
          >
            {metrics.map(({ title, value, hint, icon: Icon, tone }) => (
              <article className="metric" key={title}>
                <div className={`metric-icon ${tone}`}>
                  <Icon size={19} />
                </div>
                <h2>{title}</h2>
                {loading ? (
                  <Skeleton className="metric-skeleton" width="2ch" />
                ) : (
                  <strong>{value}</strong>
                )}
                <p>{hint}</p>
              </article>
            ))}
          </section>
          <SessionInsights
            upcoming={nextSessions}
            totals={statuses.map((label) => ({
              label,
              count: statusCounts[label],
            }))}
            loading={loading}
            unavailable={Boolean(error) && !rows.length}
            onView={(id) => {
              const row = nextSessions.find((entry) => entry.id === id);
              if (row) show({ mode: "view", row });
            }}
          />
        </div>
        <section
          id="sessions"
          className="schedule"
          aria-labelledby="schedule-heading"
        >
          <div className="section-head">
            <div>
              <p className="section-kicker">SESSION LOG</p>
              <h2 id="schedule-heading">Training schedule</h2>
            </div>
            <div className="controls">
              <label className="search">
                <Search size={16} />
                <input
                  aria-label="Search sessions"
                  placeholder="Search sessions"
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setPage(1);
                  }}
                />
              </label>
              <Select
                label="Filter by status"
                value={filter}
                onValueChange={(status) => {
                  setFilter(status);
                  setPage(1);
                }}
                options={["All statuses", ...statuses]}
              />
              <div className="schedule-mobile-sort">
                <Select
                  label="Sort sessions"
                  value={`${sort.key}:${sort.direction}`}
                  options={sortOptions}
                  onValueChange={(value) => {
                    const option = sortOptions.find((entry) => entry.value === value);
                    if (option) changeSort(option.key, option.direction);
                  }}
                />
              </div>
            </div>
          </div>
          {error && (
            <div className="alert" role="alert">
              {error}{" "}
              <button
                className="secondary"
                onClick={() => {
                  setError("");
                  setLoading(true);
                  setReload(reload + 1);
                }}
                disabled={busy}
              >
                Retry loading
              </button>
            </div>
          )}
          <div className="table-panel" aria-busy={loading}>
            {loading ? (
              <ScheduleSkeleton />
            ) : visible.length ? (
              <table aria-label="Training sessions">
                <thead>
                  <tr>
                    {sortColumns.map(({ key, label }) => {
                      const direction = sort.key === key ? sort.direction : undefined;
                      const Icon = direction === "ascending" ? ArrowUp : direction === "descending" ? ArrowDown : ArrowDownUp;
                      return (
                        <th key={key} scope="col" aria-sort={direction}>
                          <button
                            type="button"
                            className="schedule-sort-button"
                            onClick={() => changeSort(key, direction === "ascending" ? "descending" : "ascending")}
                          >
                            {label} <Icon size={13} aria-hidden="true" />
                          </button>
                        </th>
                      );
                    })}
                    <th scope="col" className="actions-head">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {visible.map((row) => (
                    <tr key={row.id}>
                      <td data-label="Session">
                        <div className="session-cell">
                          <span className="avatar session-icon">
                            <Dumbbell size={17} />
                          </span>
                          <div>
                            <strong>{row.title}</strong>
                            <small>{row.clientName}</small>
                          </div>
                        </div>
                      </td>
                      <td data-label="Trainer">
                        <span className="trainer">
                          <span
                            className="avatar trainer-avatar"
                            aria-hidden="true"
                          >
                            {initials(row.trainerName)}
                          </span>
                          {row.trainerName}
                        </span>
                      </td>
                      <td data-label="Date and time">
                        <strong className="date">
                          {dateFormat.format(new Date(row.startsAt))}
                        </strong>
                        <small>
                          {timeFormat.format(new Date(row.startsAt))}
                        </small>
                      </td>
                      <td data-label="Duration">
                        <span className="duration">
                          {row.durationMinutes} min
                        </span>
                      </td>
                      <td data-label="Status">
                        <span className={`pill status-${statusClass(row.status)}`}>
                          <i />
                          <Select
                            label={`Status for ${row.title}`}
                            value={row.status}
                            disabled={busy || !canWrite}
                            onValueChange={(status) =>
                              void changeStatus(row, status)
                            }
                            options={statuses}
                          />
                        </span>
                      </td>
                      <td data-label="Actions">
                        <div className="row-actions">
                          <button
                            type="button"
                            className="icon-button"
                            aria-label={`View ${row.title}`}
                            title="View"
                            onClick={() => show({ mode: "view", row })}
                          >
                            <Eye size={16} />
                          </button>
                          <button
                            type="button"
                            className="icon-button"
                            aria-label={`Edit ${row.title}`}
                            title="Edit"
                            disabled={busy}
                            hidden={!canWrite}
                            onClick={() => show({ mode: "edit", row })}
                          >
                            <Pencil size={15} />
                          </button>
                          <button
                            type="button"
                            className="icon-button delete-icon"
                            aria-label={`Delete ${row.title}`}
                            title="Delete"
                            disabled={busy}
                            hidden={!canWrite}
                            onClick={() => show({ mode: "delete", row })}
                          >
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <div className="empty">
                <CalendarDays size={28} />
                <strong>
                  {error
                    ? "Sessions unavailable"
                    : rows.length
                      ? "No sessions match your filters"
                      : "No sessions yet"}
                </strong>
                <p>
                  {error
                    ? "Try loading the schedule again."
                    : rows.length
                      ? "Change the search, date, or status filter."
                      : "Select New session to schedule your first training session."}
                </p>
              </div>
            )}
            {matched.length > 0 && (
              <footer className="table-footer">
                <span>
                  Showing {start + 1}-{start + visible.length} of{" "}
                  {matched.length} sessions
                </span>
                <div>
                  <button
                    className="icon-button"
                    aria-label="Previous page"
                    disabled={activePage === 1}
                    onClick={() => setPage(activePage - 1)}
                  >
                    <ChevronLeft size={17} />
                  </button>
                  <span>
                    {activePage} / {pages}
                  </span>
                  <button
                    className="icon-button"
                    aria-label="Next page"
                    disabled={activePage === pages}
                    onClick={() => setPage(activePage + 1)}
                  >
                    <ChevronRight size={17} />
                  </button>
                </div>
              </footer>
            )}
          </div>
        </section>
        <div className={notice ? "toast" : "visually-hidden"} role="status">
          {notice && (
            <>
              <Check size={16} /> {notice}
              <button
                className="icon-button"
                aria-label="Dismiss notification"
                onClick={() => setNotice("")}
              >
                <X size={14} />
              </button>
            </>
          )}
        </div>
        {dialog && (
          <Dialog
            {...dialog}
            busy={pending}
            error={formError}
            close={() => setDialog(null)}
            submit={submit}
          />
        )}
      </main>
    </div>
  );
}
