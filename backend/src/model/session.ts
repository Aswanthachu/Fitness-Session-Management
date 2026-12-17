export type SessionStatus =
  | "Scheduled"
  | "In Progress"
  | "Completed"
  | "Cancelled";

export interface SessionWrite {
  title: string;
  clientName: string;
  trainerName: string;
  startsAt: string;
  durationMinutes: number;
  status: SessionStatus;
}

export interface Session extends Omit<SessionWrite, "startsAt"> {
  id: string;
  startsAt: Date;
}
