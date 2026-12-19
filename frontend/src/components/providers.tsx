"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createContext, useContext, useState, type ReactNode } from "react";
import { createStore, useStore } from "zustand";
import type { Session, Trainer } from "../lib/api-client";

export type SortKey = "title" | "trainerName" | "startsAt" | "durationMinutes" | "status";
export type Direction = "ascending" | "descending";
export type SessionDialog = { mode: "create"; row?: undefined } | { mode: "edit" | "view" | "delete"; row: Session };
export type TrainerDialog = { mode: "create" } | { mode: "edit" | "delete"; trainer: Trainer };

const initial = {
  query: "", filter: "All statuses", selectedDate: undefined as Date | undefined, page: 1,
  sort: { key: "startsAt", direction: "ascending" } as { key: SortKey; direction: Direction },
  dialog: null as SessionDialog | null, trainerQuery: "", trainerAction: undefined as TrainerDialog | undefined,
};
type UiValues = typeof initial;
type UiStore = UiValues & { update: (patch: Partial<UiValues>) => void; reset: () => void };
const makeStore = () => createStore<UiStore>((set) => ({
  ...initial,
  update: (patch) => set(patch),
  reset: () => set(initial),
}));
const UiContext = createContext<ReturnType<typeof makeStore> | null>(null);

export function useWorkspaceUi<T>(selector: (state: UiStore) => T) {
  const store = useContext(UiContext);
  if (!store) throw new Error("Workspace UI provider is missing.");
  return useStore(store, selector);
}

export function AppProviders({ children }: { children: ReactNode }) {
  const [store] = useState(makeStore);
  const [client] = useState(() => new QueryClient({
    defaultOptions: { queries: { retry: false, staleTime: 30_000, refetchOnWindowFocus: false } },
  }));
  return <QueryClientProvider client={client}><UiContext.Provider value={store}>{children}</UiContext.Provider></QueryClientProvider>;
}
