import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, expect, test } from "vitest";
import { AppProviders, useWorkspaceUi } from "../components/providers";

afterEach(cleanup);

const mountStore = () => renderHook(() => useWorkspaceUi((state) => state), { wrapper: AppProviders });

test("updates schedule filters, sorting and dialogs in one store", () => {
  const { result } = mountStore();
  const date = new Date("2031-02-18T12:00:00Z");
  act(() => result.current.update({
    query: "strength", selectedDate: date, filter: "Scheduled", page: 2,
    sort: { key: "durationMinutes", direction: "descending" }, dialog: { mode: "create" },
    trainerQuery: "Alex", trainerAction: { mode: "create" },
  }));
  expect(result.current).toMatchObject({
    query: "strength", selectedDate: date, filter: "Scheduled", page: 2,
    sort: { key: "durationMinutes", direction: "descending" }, dialog: { mode: "create" },
    trainerQuery: "Alex", trainerAction: { mode: "create" },
  });
  act(() => result.current.reset());
  expect(result.current).toMatchObject({
    query: "", filter: "All statuses", page: 1, dialog: null, trainerQuery: "",
    sort: { key: "startsAt", direction: "ascending" },
  });
  expect(result.current.selectedDate).toBeUndefined();
  expect(result.current.trainerAction).toBeUndefined();
});

test("isolates separate provider instances", () => {
  const first = mountStore();
  const second = mountStore();
  act(() => first.result.current.update({ query: "strength" }));
  expect(first.result.current.query).toBe("strength");
  expect(second.result.current.query).toBe("");
});
