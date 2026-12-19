import { queryOptions } from "@tanstack/react-query";

export type Status = "Scheduled" | "In Progress" | "Completed" | "Cancelled";
export type SessionInput = {
  title: string; clientName: string; trainerId: string; startsAt: string;
  durationMinutes: number; status: Status;
};
export type Session = SessionInput & { id: string; trainerName: string };
export type Change = { field: string; previous: string | number | null; next: string | number | null };
export type SessionDetail = Session & {
  createdAt: string | null;
  history: { id: string; kind: "Created" | "Rescheduled" | "StatusChanged" | "Edited"; recordedAt: string; changes: Change[] }[];
};
export type Trainer = { id: string; name: string; futureSessionCount: number };
export type Account = { email: string; role: "admin" | "viewer" };

export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

export async function apiRequest<T>(path: string, options: {
  method?: string; body?: object; signal?: AbortSignal;
} = {}): Promise<T> {
  const { method = "GET", body, signal } = options;
  const response = await fetch(`/api${path}`, {
    method,
    signal,
    headers: { "X-Formline-Request": "1", ...(body !== undefined && { "Content-Type": "application/json" }) },
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    if (response.status === 401 && !path.startsWith("/auth/"))
      window.dispatchEvent(new Event("formline:unauthorized"));
    const result = await response.json().catch(() => null);
    const issue = result?.error?.details?.[0];
    throw new ApiError(issue?.field ? `${issue.field}: ${issue.message}` : result?.error?.message || "The request failed. Try again.", response.status);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()).data;
}

export const sessionList = queryOptions({
  queryKey: ["workspace", "sessions"] as const,
  queryFn: ({ signal }) => apiRequest<Session[]>("/sessions", { signal }),
});
export const sessionDetails = (id: string) => queryOptions({
  queryKey: ["workspace", "session", id] as const,
  queryFn: ({ signal }) => apiRequest<SessionDetail>(`/sessions/${id}`, { signal }),
});
export const trainerList = queryOptions({
  queryKey: ["workspace", "trainers"] as const,
  queryFn: ({ signal }) => apiRequest<Trainer[]>("/trainers", { signal }),
});
export const accountQuery = queryOptions({
  queryKey: ["account"] as const,
  staleTime: 0,
  queryFn: async ({ signal }) => {
    try { return await apiRequest<Account>("/auth/me", { signal }); }
    catch (error) {
      if (error instanceof ApiError && error.status === 401) return null;
      throw error;
    }
  },
});
