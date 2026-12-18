"use client";

import { ChevronRight, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { trainerRequest, type Trainer } from "../lib/trainers";
import { WorkspaceSidebar } from "./workspace-sidebar";
import { Skeleton } from "./ui/skeleton";

type Action = { mode: "create" } | { mode: "edit" | "delete"; trainer: Trainer };
const errorText = (error: unknown) => error instanceof Error ? error.message : "Try again.";

export default function TrainerManagement({ canWrite, onSignOut }: {
  canWrite: boolean;
  onSignOut: () => Promise<void>;
}) {
  const [trainers, setTrainers] = useState<Trainer[]>();
  const [reload, setReload] = useState(0);
  const [query, setQuery] = useState("");
  const [action, setAction] = useState<Action>();
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    trainerRequest<Trainer[]>("GET", undefined, undefined, controller.signal)
      .then((data) => { if (!controller.signal.aborted) setTrainers(data); })
      .catch((failure) => { if (!controller.signal.aborted) setError(errorText(failure)); });
    return () => controller.abort();
  }, [reload]);

  useEffect(() => {
    const element = dialog.current;
    if (!action || !element) return;
    const opener = document.activeElement;
    element.showModal();
    if (action.mode === "delete") element.querySelector("button")?.focus();
    return () => {
      element.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, [action]);

  function open(next: Action) {
    setFormError("");
    setNotice("");
    setAction(next);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || busy || !canWrite) return;
    setFormError("");
    setBusy(true);
    try {
      if (action.mode === "delete") {
        const { id } = action.trainer;
        await trainerRequest<void>("DELETE", id);
        setTrainers((previous) => previous?.filter((trainer) => trainer.id !== id));
        setNotice("Trainer removed.");
      } else {
        const name = String(new FormData(event.currentTarget).get("name") ?? "").trim();
        const saved = await trainerRequest<Trainer>(
          action.mode === "edit" ? "PUT" : "POST",
          action.mode === "edit" ? action.trainer.id : undefined,
          name,
        );
        setTrainers((previous) => [...(previous ?? []).filter(({ id }) => id !== saved.id), saved]
          .sort((a, b) => a.name.localeCompare(b.name)));
        setNotice(action.mode === "edit" ? "Trainer updated." : "Trainer added.");
      }
      setAction(undefined);
    } catch (failure) {
      setFormError(errorText(failure));
    } finally {
      setBusy(false);
    }
  }

  const visible = trainers?.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()));
  const loading = !trainers && !error;
  return (
    <div className="shell">
      <WorkspaceSidebar
        section="trainers"
        canWrite={canWrite}
        onSignOut={() => void onSignOut().catch((failure) => setError(errorText(failure)))}
      />
      <main>
        <div className="topline">
          <span>Workspace <ChevronRight size={13} /> <strong>Trainers</strong></span>
        </div>
        <section aria-labelledby="trainer-heading">
          <header className="trainer-heading">
            <div>
              <p className="section-kicker">TRAINING OPERATIONS</p>
              <h1 id="trainer-heading">Trainers</h1>
              <p>Manage the people available to assign to training sessions.</p>
            </div>
            {canWrite && <button type="button" className="primary" disabled={!trainers} onClick={() => open({ mode: "create" })}><Plus size={17} /> Add trainer</button>}
          </header>
          {error && <p className="alert" role="alert">{error}{!trainers && <button type="button" className="secondary" onClick={() => { setError(""); setReload((n) => n + 1); }}>Retry</button>}</p>}
          <div className="table-panel trainer-directory" aria-busy={loading}>
            <label className="search trainer-search">
              <Users size={16} aria-hidden="true" />
              <input aria-label="Search trainers" placeholder="Search trainers" value={query} onChange={(event) => setQuery(event.target.value)} />
            </label>
            {loading ? (
              <>
                <p role="status" className="sr-only">Loading trainers...</p>
                <div className="trainer-list" aria-hidden="true">
                  {[0, 1, 2].map((key) => <div className="trainer-row" key={key}><Skeleton width="40%" /><Skeleton width="80px" /></div>)}
                </div>
              </>
            ) : visible?.length ? (
              <ul className="trainer-list">
                {visible.map((trainer) => (
                  <li className="trainer-row" key={trainer.id}>
                    <div>
                      <strong>{trainer.name}</strong>
                      <small>{trainer.futureSessionCount} {trainer.futureSessionCount === 1 ? "future session" : "future sessions"}</small>
                    </div>
                    {canWrite && <div className="row-actions">
                      <button className="icon-button" aria-label={`Edit ${trainer.name}`} onClick={() => open({ mode: "edit", trainer })}><Pencil size={16} /></button>
                      <button className="icon-button delete-icon" aria-label={`Delete ${trainer.name}`} onClick={() => open({ mode: "delete", trainer })}><Trash2 size={16} /></button>
                    </div>}
                  </li>
                ))}
              </ul>
            ) : trainers && <p className="empty">{trainers.length ? "No trainers match your search." : "No trainers yet."}</p>}
          </div>
        </section>
        <p role="status" className={notice ? "toast" : "sr-only"}>{notice}</p>
        {action && (
          <dialog ref={dialog} aria-labelledby="trainer-dialog-title" onCancel={(event) => { event.preventDefault(); if (!busy) setAction(undefined); }}>
            <div className="dialog-head">
              <h2 id="trainer-dialog-title">{action.mode === "create" ? "Add trainer" : action.mode === "edit" ? "Edit trainer" : "Delete trainer"}</h2>
            </div>
            <form onSubmit={submit}>
              {action.mode === "delete" ? (
                <p className="muted">{action.trainer.futureSessionCount > 0
                  ? <>Reassign or delete the future sessions assigned to <strong>{action.trainer.name}</strong> before removing this trainer.</>
                  : <>Remove <strong>{action.trainer.name}</strong> from the trainer directory?</>}</p>
              ) : (
                <div className="form-grid"><label className="wide">Trainer name<input name="name" required maxLength={120} defaultValue={action.mode === "edit" ? action.trainer.name : ""} /></label></div>
              )}
              {formError && <p className="alert" role="alert">{formError}</p>}
              <div className="dialog-actions">
                <button type="button" className="secondary" disabled={busy} onClick={() => setAction(undefined)}>Cancel</button>
                <button className={action.mode === "delete" ? "danger" : "primary"} disabled={busy || (action.mode === "delete" && action.trainer.futureSessionCount > 0)}>
                  {busy ? "Working..." : action.mode === "delete" ? "Confirm delete" : "Save trainer"}
                </button>
              </div>
            </form>
          </dialog>
        )}
      </main>
    </div>
  );
}
