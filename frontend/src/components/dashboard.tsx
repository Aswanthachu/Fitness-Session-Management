"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Activity,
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
  trainerName: string;
  startsAt: string;
  durationMinutes: number;
  status: Status;
};
type Session = SessionInput & { id: string };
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
  trainerName: "",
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

function formatLocalInput(value: string) {
  const instant = new Date(value);
  return new Date(instant.getTime() - instant.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function Dialog({ mode, row, busy, error, close, submit }: DialogProps) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    const opener = document.activeElement;
    element.showModal();
    return () => {
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected) {
        opener.focus({ preventScroll: true });
      }
    };
  }, []);
  const edit = mode === "edit";
  const fields = edit
    ? { ...row, startsAt: formatLocalInput(row.startsAt) }
    : defaults;
  const heading = {
    create: "New session",
    edit: "Edit session",
    view: "Session details",
    delete: "Delete session",
  }[mode];
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "delete") return submit();
    const form = new FormData(event.currentTarget);
    const value = (key: string) => String(form.get(key) ?? "");
    const startsAt = value("startsAt");
    const instant =
      edit && startsAt === fields.startsAt
        ? new Date(row.startsAt)
        : new Date(startsAt);
    const status = statuses.find((option) => option === value("status"));
    if (!status) return;
    submit({
      title: value("title"),
      clientName: value("clientName"),
      trainerName: value("trainerName"),
      startsAt: Number.isFinite(instant.getTime()) ? instant.toISOString() : "",
      durationMinutes: Number(value("durationMinutes")),
      status,
    });
  }
  return (
    <dialog
      ref={dialog}
      aria-labelledby="dialog-title"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) close();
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
        <dl className="details">
          <dt>Title</dt>
          <dd>{row.title}</dd>
          <dt>Client</dt>
          <dd>{row.clientName}</dd>
          <dt>Trainer</dt>
          <dd>{row.trainerName}</dd>
          <dt>Starts</dt>
          <dd>
            {dateFormat.format(new Date(row.startsAt))},{" "}
            {timeFormat.format(new Date(row.startsAt))}
          </dd>
          <dt>Duration</dt>
          <dd>{row.durationMinutes} min</dd>
          <dt>Status</dt>
          <dd>{row.status}</dd>
        </dl>
      ) : (
        <form onSubmit={handleSubmit}>
          {mode === "delete" ? (
            <p className="muted">
              Delete <strong>{row.title}</strong>? This action cannot be undone.
            </p>
          ) : (
            <div className="form-grid">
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
              <label>
                Trainer name
                <input
                  name="trainerName"
                  defaultValue={fields.trainerName}
                  required
                  maxLength={120}
                />
              </label>
              <label className="wide">
                Date and time (local)
                <input
                  name="startsAt"
                  type="datetime-local"
                  defaultValue={fields.startsAt}
                  required
                />
              </label>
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
              <label>
                Status
                <select name="status" defaultValue={fields.status}>
                  {statuses.map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
            </div>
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
              disabled={busy}
              onClick={close}
            >
              Cancel
            </button>
            <button
              className={mode === "delete" ? "danger" : "primary"}
              disabled={busy}
            >
              {busy
                ? "Saving..."
                : mode === "delete"
                  ? "Delete session"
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
  const [page, setPage] = useState(1);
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
  const matched = [];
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
      (!needle ||
        [row.title, row.clientName, row.trainerName].some((value) =>
          value.toLowerCase().includes(needle),
        ))
    )
      matched.push(row);
  }
  const pages = Math.max(1, Math.ceil(matched.length / pageSize));
  const activePage = Math.min(page, pages);
  const start = (activePage - 1) * pageSize;
  const visible = matched.slice(start, start + pageSize);
  const busy = loading || pending || changing !== null;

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
      tone: "mint",
    },
    {
      title: "Upcoming",
      value: upcoming,
      hint: "Scheduled from now onward",
      icon: Clock3,
      tone: "sand",
    },
    {
      title: "Completed",
      value: statusCounts.Completed,
      hint: "Training sessions finished",
      icon: Check,
      tone: "blue",
    },
  ];

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="sidebar-head">
          <a href="#overview" className="brand">
            <span className="brand-mark">
              <Activity size={23} />
            </span>
            <span>
              Formline<span className="brand-dot">.</span>
              <small>TRAINING ADMIN</small>
            </span>
          </a>
          <nav aria-label="Workspace">
            <p>WORKSPACE</p>
            <a className="nav-active" href="#overview">
              <Activity size={17} /> Overview
            </a>
            <a href="#sessions">
              <CalendarDays size={17} /> Sessions
            </a>
          </nav>
        </div>
        <div className="sidebar-foot">
          <span className="avatar admin-avatar">TA</span>
          <div>
            {canWrite ? "Training Admin" : "Viewer"}
            <small>Operations workspace</small>
            {onSignOut && (
              <button
                type="button"
                className="sign-out"
                onClick={() => {
                  setError("");
                  void onSignOut().catch(() =>
                    setError("Could not sign out. Try again."),
                  );
                }}
              >
                Sign out
              </button>
            )}
          </div>
        </div>
      </aside>
      <main id="overview">
        <div className="topline">
          <span>
            Workspace <ChevronRight size={13} /> <strong>Overview</strong>
          </span>
          {now > 0 && (
            <time
              dateTime={formatLocalInput(new Date(now).toISOString()).slice(
                0,
                10,
              )}
            >
              <CalendarDays size={15} /> {dateFormat.format(now)}
            </time>
          )}
        </div>
        <header className="hero">
          <div className="hero-content">
            <p className="eyebrow">
              <span /> TRAINING OPERATIONS
            </p>
            <h1>
              Session overview<span>.</span>
            </h1>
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
        <div className="overview-grid">
          <section className="metrics" aria-label="Session totals">
            {metrics.map(({ title, value, hint, icon: Icon, tone }) => (
              <article className="metric" key={title}>
                <div className={`metric-icon ${tone}`}>
                  <Icon size={19} />
                </div>
                <h2>{title}</h2>
                <strong>{loading ? "-" : value}</strong>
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
              <select
                aria-label="Filter by status"
                value={filter}
                onChange={(event) => {
                  setFilter(event.target.value);
                  setPage(1);
                }}
              >
                {["All statuses", ...statuses].map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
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
              <p className="empty" role="status">
                Loading sessions...
              </p>
            ) : visible.length ? (
              <table aria-label="Training sessions">
                <thead>
                  <tr>
                    <th scope="col">Session / Client</th>
                    <th scope="col">Trainer</th>
                    <th scope="col">Date and time</th>
                    <th scope="col">Duration</th>
                    <th scope="col">Status</th>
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
                        <span className={`pill ${statusClass(row.status)}`}>
                          <i />
                          <select
                            aria-label={`Status for ${row.title}`}
                            value={row.status}
                            disabled={busy || !canWrite}
                            onChange={(event) =>
                              changeStatus(row, event.target.value)
                            }
                          >
                            {statuses.map((status) => (
                              <option key={status}>{status}</option>
                            ))}
                          </select>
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
                      ? "Change the search or status filter."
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
