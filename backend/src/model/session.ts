export type SessionStatus =
  | "Scheduled"
  | "In Progress"
  | "Completed"
  | "Cancelled";

export interface SessionWrite {
  title: string;
  clientName: string;
  trainerId: string;
  startsAt: string;
  durationMinutes: number;
  status: SessionStatus;
}

export interface Session extends Omit<SessionWrite, "startsAt"> {
  id: string;
  startsAt: Date;
  trainerName: string;
}

export interface SessionChange {
  field: string;
  previous: string | number | null;
  next: string | number | null;
}

export interface SessionEvent {
  id: string;
  kind: "Created" | "Rescheduled" | "StatusChanged" | "Edited";
  recordedAt: Date;
  changes: SessionChange[];
}

export interface SessionDetails extends Session {
  createdAt: Date | null;
  history: SessionEvent[];
}
