import {
  cleanup,
  fireEvent,
  render as renderComponent,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import type { ReactElement } from "react";
import { AppProviders } from "./providers";
import AccessGate from "./access-gate";
import Dashboard from "./dashboard";
import TrainerManagement from "./trainer-management";

function render(component: ReactElement) {
  return renderComponent(component, { wrapper: AppProviders });
}

const row = {
  id: "bbd1f172-a9cc-49c3-8e26-bc1a805abf40",
  title: "Strength training",
  clientName: "Taylor Reed",
  trainerName: "Morgan Lane",
  trainerId: "518af31c-62e8-4982-9ae6-9222c4f742e5",
  startsAt: "2099-01-01T12:00:00.000Z",
  durationMinutes: 45,
  status: "Scheduled",
};

beforeEach(() => {
  // Radix scrolls the active option into view; jsdom has no layout engine.
  HTMLElement.prototype.scrollIntoView = vi.fn();
  HTMLDialogElement.prototype.showModal ??= function () {
    this.setAttribute("open", "");
  };
  HTMLDialogElement.prototype.close ??= function () {
    this.removeAttribute("open");
  };
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

test("shows loading placeholders until the session check finishes", async () => {
  let finish!: (response: Response) => void;
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => { finish = resolve; })));
  const { container } = render(<AccessGate />);

  expect(screen.getByRole("status").textContent).toBe("Checking your session...");
  expect(container.querySelectorAll(".access-form .skeleton")).toHaveLength(5);
  expect(screen.queryByLabelText("Email")).toBeNull();

  finish(new Response(null, { status: 401 }));
  await screen.findByLabelText("Email");
  expect(container.querySelector(".skeleton")).toBeNull();
});

test("signs in and signs out through the shared account query", async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(new Response(null, { status: 401 }))
    .mockResolvedValueOnce(Response.json({ data: { email: "admin@example.com", role: "admin" } }))
    .mockResolvedValueOnce(Response.json({ data: [] }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  render(<AccessGate />);
  fireEvent.change(await screen.findByLabelText("Email"), { target: { value: "admin@example.com" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "local-test-password" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in" }));
  await screen.findByText("No sessions yet");
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  expect((await screen.findByLabelText<HTMLInputElement>("Password")).value).toBe("");
  expect(fetcher.mock.calls.map(([path]) => path)).toEqual([
    "/api/auth/me", "/api/auth/login", "/api/sessions", "/api/auth/logout",
  ]);
});

test("shows placeholders in each dashboard section until sessions arrive", async () => {
  let finish!: (response: Response) => void;
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((resolve) => { finish = resolve; })));
  const { container } = render(<Dashboard />);

  expect(screen.getByText("Loading sessions...").getAttribute("role")).toBe("status");
  for (const name of ["Session totals", "Status breakdown", "Upcoming timeline"]) {
    const region = screen.getByRole("region", { name });
    expect(region.getAttribute("aria-busy")).toBe("true");
    expect(region.querySelector(".skeleton")).not.toBeNull();
  }
  expect(container.querySelectorAll(".schedule-skeleton tbody tr")).toHaveLength(4);
  expect(screen.queryByRole("table")).toBeNull();

  finish(Response.json({ data: [row] }));
  await screen.findByRole("table", { name: "Training sessions" });
  expect(container.querySelector(".skeleton")).toBeNull();
});

test("preserves the edit draft when going back and only saves after confirmation", async () => {
  const edited = { ...row, title: "Updated strength training" };
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ data: [row] }))
    .mockResolvedValueOnce(Response.json({ data: [{ id: row.trainerId, name: row.trainerName, futureSessionCount: 1 }] }))
    .mockResolvedValueOnce(Response.json({ data: edited }));
  vi.stubGlobal("fetch", fetcher);
  render(<Dashboard />);
  fireEvent.click(await screen.findByRole("button", { name: `Edit ${row.title}` }));
  const popup = await screen.findByRole("dialog", { name: "Edit session" });
  const title = within(popup).getByRole<HTMLInputElement>("textbox", { name: "Session title" });
  await waitFor(() => expect(within(popup).getByRole("combobox", { name: "Trainer" }).textContent).toBe(row.trainerName));
  fireEvent.change(title, { target: { value: edited.title } });
  fireEvent.click(within(popup).getByRole("button", { name: "Save changes" }));
  await screen.findByRole("dialog", { name: "Confirm changes" });
  expect(fetcher).toHaveBeenCalledTimes(2);
  fireEvent.click(within(popup).getByRole("button", { name: "Back to editing" }));
  expect(title.value).toBe(edited.title);
  fireEvent.click(within(popup).getByRole("button", { name: "Save changes" }));
  fireEvent.click(await within(popup).findByRole("button", { name: "Confirm save" }));
  await screen.findByText("Session updated.");
  expect(fetcher).toHaveBeenLastCalledWith(
    `/api/sessions/${row.id}`,
    expect.objectContaining({ method: "PUT", body: expect.stringContaining(edited.title) }),
  );
});

test("cancels deletion without making a request and deletes only on confirmation", async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ data: [row] }))
    .mockResolvedValueOnce(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  render(<Dashboard />);
  const trigger = await screen.findByRole("button", { name: `Delete ${row.title}` });
  fireEvent.click(trigger);
  const firstPopup = await screen.findByRole("dialog", { name: "Delete session" });
  fireEvent.click(within(firstPopup).getByRole("button", { name: "Cancel" }));
  expect(fetcher).toHaveBeenCalledTimes(1);
  fireEvent.click(trigger);
  const secondPopup = await screen.findByRole("dialog", { name: "Delete session" });
  fireEvent.click(within(secondPopup).getByRole("button", { name: "Confirm delete" }));
  await screen.findByText("Session deleted.");
  expect(fetcher).toHaveBeenLastCalledWith(
    `/api/sessions/${row.id}`,
    expect.objectContaining({ method: "DELETE" }),
  );
  expect(screen.queryByRole("table", { name: "Training sessions" })).toBeNull();
});

async function selectOption(trigger: HTMLElement, option: string) {
  fireEvent.keyDown(trigger, { key: "Enter" });
  fireEvent.click(await screen.findByRole("option", { name: option }));
}

test("shows the current schedule and recorded reschedule in session details", async () => {
  const original = "2098-12-31T12:00:00.000Z";
  const recordedAt = "2098-12-01T11:30:00.000Z";
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ data: [row] }))
    .mockResolvedValueOnce(Response.json({ data: {
      ...row,
      createdAt: "2098-11-01T09:00:00.000Z",
      history: [{
        id: "7f619a51-af43-41fc-bffe-5a93d1685cf0",
        kind: "Rescheduled",
        recordedAt,
        changes: [{ field: "startsAt", previous: original, next: row.startsAt }],
      }],
    } })));
  render(<Dashboard />);
  fireEvent.click(await screen.findByRole("button", { name: `View ${row.title}` }));
  const details = within(await screen.findByRole("dialog", { name: "Session details" }));
  expect(details.getByText("Scheduled end")).toBeTruthy();
  const history = within(details.getByRole("region", { name: "Activity history" }));
  await history.findByText("Session rescheduled");
  const format = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
  expect(history.getByText(format.format(new Date(original)))).toBeTruthy();
  expect(history.getByText(format.format(new Date(recordedAt)))).toBeTruthy();
});

test("creates a session with the selected trainer ID", async () => {
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ data: [] }))
    .mockResolvedValueOnce(Response.json({ data: [{ id: row.trainerId, name: row.trainerName, futureSessionCount: 0 }] }))
    .mockResolvedValueOnce(Response.json({ data: row }));
  vi.stubGlobal("fetch", fetcher);
  render(<Dashboard />);
  const trigger = screen.getByRole<HTMLButtonElement>("button", { name: "New session" });
  await waitFor(() => expect(trigger.disabled).toBe(false));
  fireEvent.click(trigger);
  const form = within(await screen.findByRole("dialog", { name: "New session" }));
  fireEvent.change(form.getByLabelText("Session title"), { target: { value: row.title } });
  fireEvent.change(form.getByLabelText("Client name"), { target: { value: row.clientName } });
  const startsAt = new Date();
  startsAt.setHours(12, 30, 0, 0);
  fireEvent.click(form.getByRole("button", { name: "Choose session date" }));
  const calendar = await screen.findByRole("dialog", { name: "Choose a session date" });
  fireEvent.click(within(calendar).getByRole("button", { name: /^Today,/ }));
  fireEvent.change(form.getByLabelText("Time"), { target: { value: "12:30" } });
  const trainer = form.getByRole<HTMLButtonElement>("combobox", { name: "Trainer" });
  await waitFor(() => expect(trainer.disabled).toBe(false));
  await selectOption(trainer, row.trainerName);
  fireEvent.click(form.getByRole("button", { name: "Create session" }));
  await screen.findByText("Session created.");
  const [path, request] = fetcher.mock.lastCall!;
  expect(path).toBe("/api/sessions");
  expect(request.method).toBe("POST");
  expect(JSON.parse(request.body)).toMatchObject({
    trainerId: row.trainerId,
    startsAt: startsAt.toISOString(),
  });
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
  await selectOption(status, "Completed");
  await timeline.findByText("No upcoming sessions.");
  await screen.findByText("Status updated.");
  expect(fetcher).toHaveBeenLastCalledWith(
    `/api/sessions/${row.id}/status`,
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

  await selectOption(
    screen.getByRole("combobox", { name: "Filter by status" }),
    "Scheduled",
  );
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
  const status = await screen.findByRole("combobox", {
    name: "Status for Strength training",
  });
  await selectOption(status, "Cancelled");
  expect((await screen.findByRole("alert")).textContent).toContain(
    "Session not found.",
  );
  await waitFor(() => expect(status.textContent).toBe("Scheduled"));
});

test("sorts the schedule numerically in either direction without refetching", async () => {
  const long = { ...row, id: "long", title: "Long session", durationMinutes: 120 };
  const short = { ...row, id: "short", title: "Short session", durationMinutes: 9 };
  const fetcher = vi.fn().mockResolvedValue(Response.json({ data: [long, short] }));
  vi.stubGlobal("fetch", fetcher);
  render(<Dashboard />);
  const table = within(await screen.findByRole("table", { name: "Training sessions" }));
  const duration = table.getByRole("button", { name: "Duration" });
  fireEvent.click(duration);
  expect(table.getAllByRole("row")[1]?.textContent).toContain(short.title);
  expect(duration.closest("th")?.getAttribute("aria-sort")).toBe("ascending");
  fireEvent.click(duration);
  expect(table.getAllByRole("row")[1]?.textContent).toContain(long.title);
  expect(duration.closest("th")?.getAttribute("aria-sort")).toBe("descending");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("shows shared workspace navigation on the Trainers page", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ data: [] })));
  render(<TrainerManagement canWrite onSignOut={async () => {}} />);
  const navigation = within(screen.getByRole("navigation", { name: "Workspace" }));
  expect(navigation.getByRole("link", { name: "Trainers" }).getAttribute("aria-current")).toBe("page");
  expect(navigation.getByRole("link", { name: "Sessions" }).getAttribute("href")).toBe("/#sessions");
  await screen.findByText("No trainers yet.");
});

test("adds a trainer through the directory form and updates the cached list", async () => {
  const trainer = { id: row.trainerId, name: "Morgan Lane", futureSessionCount: 0 };
  const fetcher = vi.fn()
    .mockResolvedValueOnce(Response.json({ data: [] }))
    .mockResolvedValueOnce(Response.json({ data: trainer }, { status: 201 }));
  vi.stubGlobal("fetch", fetcher);
  render(<TrainerManagement canWrite onSignOut={async () => {}} />);
  await screen.findByText("No trainers yet.");
  fireEvent.click(screen.getByRole("button", { name: "Add trainer" }));
  const modal = within(await screen.findByRole("dialog", { name: "Add trainer" }));
  fireEvent.change(modal.getByLabelText("Trainer name"), { target: { value: "  Morgan Lane  " } });
  fireEvent.click(modal.getByRole("button", { name: "Save trainer" }));
  await screen.findByText("Trainer added.");
  expect(screen.getByText(trainer.name)).toBeTruthy();
  expect(fetcher).toHaveBeenLastCalledWith("/api/trainers", expect.objectContaining({
    method: "POST", body: '{"name":"Morgan Lane"}',
  }));
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test("warns about future assignments and does not submit a trainer removal", async () => {
  const fetcher = vi.fn().mockResolvedValue(Response.json({ data: [{ id: row.trainerId, name: "Morgan Lane", futureSessionCount: 1 }] }));
  vi.stubGlobal("fetch", fetcher);
  render(<TrainerManagement canWrite onSignOut={async () => {}} />);
  fireEvent.click(await screen.findByRole("button", { name: "Delete Morgan Lane" }));
  const modal = within(await screen.findByRole("dialog", { name: "Delete trainer" }));
  expect(modal.getByText(/future sessions assigned/)).toBeTruthy();
  const confirm = modal.getByRole<HTMLButtonElement>("button", { name: "Confirm delete" });
  expect(confirm.disabled).toBe(true);
  fireEvent.click(confirm);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("filters the schedule by a selected local date and can clear it", async () => {
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      Response.json({
        data: [
          { ...row, id: "f1207fd4-e06a-42e6-8a14-26cfe0bb068c", title: "Today's training", startsAt: today.toISOString() },
          row,
        ],
      }),
    ),
  );
  render(<Dashboard />);
  const schedule = within(await screen.findByRole("table", { name: "Training sessions" }));
  expect(schedule.getByText(row.title)).toBeTruthy();

  const trigger = screen.getByRole("button", { name: "All dates" });
  fireEvent.click(trigger);
  const calendar = await screen.findByRole("dialog", { name: "Filter by date" });
  fireEvent.click(within(calendar).getByRole("button", { name: /^Today,/ }));
  expect(schedule.getByText("Today's training")).toBeTruthy();
  expect(schedule.queryByText(row.title)).toBeNull();

  fireEvent.click(trigger);
  fireEvent.click(await screen.findByRole("button", { name: "Clear date" }));
  expect(schedule.getByText(row.title)).toBeTruthy();
});
