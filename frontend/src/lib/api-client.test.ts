import { QueryClient } from "@tanstack/react-query";
import { afterEach, expect, test, vi } from "vitest";
import { accountQuery, apiRequest, sessionDetails, sessionList, trainerList } from "./api-client";

afterEach(() => vi.unstubAllGlobals());

test("serializes writes with the request marker and handles empty success responses", async () => {
  const fetcher = vi.fn().mockResolvedValue(new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  const signal = new AbortController().signal;
  await expect(apiRequest("/trainers/a", { method: "PUT", body: { name: "Alex" }, signal })).resolves.toBeUndefined();
  expect(fetcher).toHaveBeenCalledWith("/api/trainers/a", {
    method: "PUT", signal,
    headers: { "X-Formline-Request": "1", "Content-Type": "application/json" },
    body: '{"name":"Alex"}',
  });
});

test("surfaces field errors and handles a non-JSON upstream response", async () => {
  vi.stubGlobal("fetch", vi.fn()
    .mockResolvedValueOnce(Response.json({ error: { details: [{ field: "title", message: "Required" }] } }, { status: 400 }))
    .mockResolvedValueOnce(new Response("Unavailable", { status: 503 })));
  await expect(apiRequest("/sessions")).rejects.toMatchObject({ status: 400, message: "title: Required" });
  await expect(apiRequest("/sessions")).rejects.toMatchObject({ status: 503, message: "The request failed. Try again." });
});

test("distinguishes signed-out account checks from expired workspace requests", async () => {
  vi.stubGlobal("fetch", vi.fn().mockImplementation(() => Promise.resolve(new Response(null, { status: 401 }))));
  const expired = vi.fn();
  window.addEventListener("formline:unauthorized", expired);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  try {
    await expect(client.fetchQuery(accountQuery)).resolves.toBeNull();
    expect(expired).not.toHaveBeenCalled();
    await expect(client.fetchQuery(sessionList)).rejects.toMatchObject({ status: 401 });
    expect(expired).toHaveBeenCalledTimes(1);
  } finally {
    client.clear();
    window.removeEventListener("formline:unauthorized", expired);
  }
});

test("caches trainer lists separately from session lists and individual details", async () => {
  const fetcher = vi.fn().mockImplementation((path: string) => Promise.resolve(Response.json({ data: { path } })));
  vi.stubGlobal("fetch", fetcher);
  const client = new QueryClient({ defaultOptions: { queries: { staleTime: Infinity } } });
  try {
    await client.fetchQuery(sessionList);
    await client.fetchQuery(trainerList);
    await client.fetchQuery(sessionDetails("test-id"));
    await client.fetchQuery(trainerList);
    expect(fetcher.mock.calls.map(([path]) => path)).toEqual(["/api/sessions", "/api/trainers", "/api/sessions/test-id"]);
  } finally {
    client.clear();
  }
});
