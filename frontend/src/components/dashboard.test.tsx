import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import Dashboard from "./dashboard";

const row = {
  id: "sample",
  title: "Strength training",
  clientName: "Taylor Reed",
  trainerName: "Morgan Lane",
  startsAt: "2099-01-01T12:00:00.000Z",
  durationMinutes: 45,
  status: "Scheduled",
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("filters sessions, updates status, and updates the dashboard counts", async () => {
  const fetcher = vi
    .fn()
    .mockResolvedValueOnce(Response.json({ data: [row] }))
    .mockResolvedValueOnce(
      Response.json({ data: { ...row, status: "Completed" } }),
    );
  vi.stubGlobal("fetch", fetcher);
  render(<Dashboard />);
  const status = await screen.findByRole("combobox", {
    name: "Status for Strength training",
  });
  const totals = within(screen.getByRole("region", { name: "Session totals" }));
  expect(
    within(totals.getByText("Upcoming").closest("article")!).getByText("1"),
  ).toBeTruthy();

  const timeline = within(
    screen.getByRole("region", { name: "Upcoming timeline" }),
  );
  expect(
    timeline.getByRole("button", { name: "Open Strength training details" }),
  ).toBeTruthy();
  fireEvent.change(status, { target: { value: "Completed" } });
  await timeline.findByText("No upcoming sessions.");
  await screen.findByText("Status updated.");
  expect(fetcher).toHaveBeenLastCalledWith(
    "/api/sessions/sample/status",
    expect.objectContaining({
      method: "PATCH",
      body: '{"status":"Completed"}',
    }),
  );
  expect(
    within(totals.getByText("Completed").closest("article")!).getByText("1"),
  ).toBeTruthy();
  expect(
    within(totals.getByText("Upcoming").closest("article")!).getByText("0"),
  ).toBeTruthy();

  fireEvent.change(screen.getByRole("combobox", { name: "Filter by status" }), {
    target: { value: "Scheduled" },
  });
  expect(screen.queryByText("Strength training")).toBeNull();
  expect(screen.getByText("No sessions match your filters")).toBeTruthy();
});

test("keeps the previous status if the API rejects a change", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({ data: [row] }))
      .mockResolvedValueOnce(
        Response.json(
          { error: { message: "Session not found." } },
          { status: 404 },
        ),
      ),
  );
  render(<Dashboard />);
  const status = await screen.findByRole<HTMLSelectElement>("combobox", {
    name: "Status for Strength training",
  });
  fireEvent.change(status, { target: { value: "Cancelled" } });
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Session not found.",
  );
  await waitFor(() => expect(status.value).toBe("Scheduled"));
});
