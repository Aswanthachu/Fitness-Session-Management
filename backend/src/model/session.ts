import type { SessionInput } from "../request/sessionRequest.ts";

export type Session = Omit<SessionInput, "startsAt"> & {
  id: string;
  startsAt: Date;
};
