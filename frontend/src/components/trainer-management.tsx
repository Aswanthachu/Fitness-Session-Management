"use client";

import { ChevronRight, Pencil, Plus, Trash2, Users } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useForm } from "react-hook-form";
import { useShallow } from "zustand/react/shallow";
import { apiRequest, trainerList, type Trainer } from "../lib/api-client";
import { useWorkspaceUi, type TrainerDialog as Action } from "./providers";
import { WorkspaceSidebar } from "./workspace-sidebar";
import { Skeleton } from "./ui/skeleton";

const errorText = (error: unknown) => error instanceof Error ? error.message : "Try again.";

export default function TrainerManagement({ canWrite, onSignOut }: {
  canWrite: boolean;
  onSignOut: () => Promise<void>;
}) {
  const client = useQueryClient();
  const { data: trainers, error: queryError, isPending: loading, refetch } = useQuery(trainerList);
  const { query, action, update } = useWorkspaceUi(useShallow((state) => ({
    query: state.trainerQuery, action: state.trainerAction, update: state.update,
  })));
  const { register, reset, handleSubmit, formState } = useForm<{ name: string }>({ defaultValues: { name: "" } });
  const [signOutError, setSignOutError] = useState("");
  const [notice, setNotice] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const mutation = useMutation({
    mutationFn: ({ action, name }: { action: Action; name?: string }) => {
      const path = action.mode === "create" ? "/trainers" : `/trainers/${action.trainer.id}`;
      const method = action.mode === "create" ? "POST" : action.mode === "edit" ? "PUT" : "DELETE";
      return apiRequest<Trainer | undefined>(path, { method, body: name === undefined ? undefined : { name } });
    },
  });
  const busy = mutation.isPending;
  const error = signOutError || queryError?.message;
  const formError = mutation.error?.message || formState.errors.name?.message;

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
    mutation.reset();
    setNotice("");
    reset({ name: next.mode === "edit" ? next.trainer.name : "" });
    update({ trainerAction: next });
  }

  async function submit(name?: string) {
    if (!action || busy || !canWrite) return;
    try {
      const saved = await mutation.mutateAsync({ action, name });
      client.setQueryData(trainerList.queryKey, (previous) => {
        if (saved) return [...(previous ?? []).filter(({ id }) => id !== saved.id), saved]
          .sort((a, b) => a.name.localeCompare(b.name));
        return action.mode === "delete" ? previous?.filter(({ id }) => id !== action.trainer.id) : previous;
      });
      if (action.mode === "edit") void client.invalidateQueries({ queryKey: ["workspace", "sessions"] });
      if (action.mode === "edit") void client.invalidateQueries({ queryKey: ["workspace", "session"] });
      setNotice(action.mode === "delete" ? "Trainer removed." : action.mode === "edit" ? "Trainer updated." : "Trainer added.");
      update({ trainerAction: undefined });
    } catch {
      // The mutation error is displayed in the form.
    }
  }

  function submitForm(event: FormEvent<HTMLFormElement>) {
    if (action?.mode === "delete") {
      event.preventDefault();
      void submit();
    } else {
      void handleSubmit(({ name }) => submit(name.trim()))(event);
    }
  }

  const visible = trainers?.filter(({ name }) => name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div className="shell">
      <WorkspaceSidebar
        section="trainers"
        canWrite={canWrite}
        onSignOut={() => void onSignOut().catch((failure) => setSignOutError(errorText(failure)))}
      />
      <main>
        <div className="topline">
          <span>Workspace <ChevronRight size={13} /> <strong>Trainers</strong></span>
        </div>
        <section aria-labelledby="trainer-heading">
          <header className="trainer-heading flex flex-wrap items-end justify-between gap-3.5 [margin-block:22px_18px]">
            <div>
              <p className="section-kicker">TRAINING OPERATIONS</p>
              <h1 id="trainer-heading">Trainers</h1>
              <p>Manage the people available to assign to training sessions.</p>
            </div>
            {canWrite && <button type="button" className="primary" disabled={!trainers} onClick={() => open({ mode: "create" })}><Plus size={17} /> Add trainer</button>}
          </header>
          {error && <p className="alert" role="alert">{error}{!trainers && <button type="button" className="secondary" onClick={() => { setSignOutError(""); void refetch(); }}>Retry</button>}</p>}
          <div className="table-panel py-3 px-[clamp(12px,_3vw,_22px)]" aria-busy={loading}>
            <label className="search trainer-search">
              <Users size={16} aria-hidden="true" />
              <input aria-label="Search trainers" placeholder="Search trainers" value={query} onChange={(event) => update({ trainerQuery: event.target.value })} />
            </label>
            {loading ? (
              <>
                <p role="status" className="sr-only">Loading trainers...</p>
                <div className="trainer-list" aria-hidden="true">
                  {[0, 1, 2].map((key) => <div className="trainer-row flex items-center justify-between gap-2 min-h-14.5 py-2 border-t border-ui-line wrap-anywhere" key={key}><Skeleton width="40%" /><Skeleton width="80px" /></div>)}
                </div>
              </>
            ) : visible?.length ? (
              <ul className="trainer-list">
                {visible.map((trainer) => (
                  <li className="trainer-row flex items-center justify-between gap-2 min-h-14.5 py-2 border-t border-ui-line wrap-anywhere" key={trainer.id}>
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
          <dialog ref={dialog} aria-labelledby="trainer-dialog-title" onCancel={(event) => { event.preventDefault(); if (!busy) update({ trainerAction: undefined }); }}>
            <div className="dialog-head">
              <h2 id="trainer-dialog-title">{action.mode === "create" ? "Add trainer" : action.mode === "edit" ? "Edit trainer" : "Delete trainer"}</h2>
            </div>
            <form onSubmit={submitForm}>
              {action.mode === "delete" ? (
                <p className="muted">{action.trainer.futureSessionCount > 0
                  ? <>Reassign or delete the future sessions assigned to <strong>{action.trainer.name}</strong> before removing this trainer.</>
                  : <>Remove <strong>{action.trainer.name}</strong> from the trainer directory?</>}</p>
              ) : (
                <div className="form-grid"><label className="wide">Trainer name<input {...register("name", { validate: (value) => Boolean(value.trim()) || "Enter a trainer name.", maxLength: 120 })} required maxLength={120} /></label></div>
              )}
              {formError && <p className="alert" role="alert">{formError}</p>}
              <div className="dialog-actions">
                <button type="button" className="secondary" disabled={busy} onClick={() => update({ trainerAction: undefined })}>Cancel</button>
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
