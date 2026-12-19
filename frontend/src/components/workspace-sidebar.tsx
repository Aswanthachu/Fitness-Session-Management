"use client";

import { Activity, CalendarDays, Users } from "lucide-react";
import Link from "next/link";

export function WorkspaceSidebar({ section, canWrite, onSignOut }: {
  section: "overview" | "trainers";
  canWrite: boolean;
  onSignOut?: () => void;
}) {
  const dashboard = section === "overview";
  return (
    <aside className="sidebar">
      <div className="sidebar-head">
        <Link href={dashboard ? "#overview" : "/"} className="brand">
          <span className="brand-mark"><Activity size={23} /></span>
          <span>
            Formline<span className="text-ui-accent">.</span>
            <small>TRAINING OPERATIONS</small>
          </span>
        </Link>
        <nav aria-label="Workspace">
          <p>WORKSPACE</p>
          <Link href={dashboard ? "#overview" : "/"} aria-current={dashboard ? "page" : undefined}>
            <Activity size={17} /> Overview
          </Link>
          <Link href={dashboard ? "#sessions" : "/#sessions"}>
            <CalendarDays size={17} /> Sessions
          </Link>
          <Link href="/trainers" aria-current={!dashboard ? "page" : undefined}>
            <Users size={17} /> Trainers
          </Link>
        </nav>
      </div>
      <div className="sidebar-foot">
        <span className="avatar admin-avatar" aria-hidden="true">{canWrite ? "TA" : "V"}</span>
        <div>
          {canWrite ? "Training Admin" : "Viewer"}
          <small>Operations workspace</small>
          {onSignOut && (
            <button type="button" className="text-ui-accent underline min-h-8" onClick={onSignOut}>
              Sign out
            </button>
          )}
        </div>
      </div>
    </aside>
  );
}
