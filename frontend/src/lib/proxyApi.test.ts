// @vitest-environment node
import { afterEach, expect, test, vi } from "vitest";
import * as auth from "../app/api/auth/[action]/route";
import * as sessions from "../app/api/sessions/[[...path]]/route";
import * as trainers from "../app/api/trainers/[[...path]]/route";
import { proxyApi } from "./proxyApi";

const origin = "https://web.example.test";
const upstream = "https://api.example.test";
const token = "a".repeat(43);
const id = "518af31c-62e8-4982-9ae6-9222c4f742e5";
const params = (path?: string[]) => ({ params: Promise.resolve({ path }) });

afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

test("forwards API body, selected headers and cookies and preserves response metadata", async () => {
  vi.stubEnv("API_INTERNAL_URL", upstream);
  const fetcher = vi.fn().mockResolvedValue(new Response('{"data":{}}', {
    status: 201,
    headers: { "Content-Type": "application/json", Location: "/api/sessions/id", "Set-Cookie": "formline_session=test; HttpOnly" },
  }));
  vi.stubGlobal("fetch", fetcher);
  const response = await proxyApi(new Request(origin, {
    method: "POST", body: '{"title":"Strength"}', headers: {
      "Content-Type": "application/json", "X-Formline-Request": "1",
      Cookie: `other=value; formline_session=${token}`, "X-Unrelated": "value",
    },
  }), "/api/sessions");
  const [url, init] = fetcher.mock.calls[0]!;
  expect(url.href).toBe(`${upstream}/api/sessions`);
  expect(Object.fromEntries(init.headers)).toEqual({
    "content-type": "application/json", cookie: `formline_session=${token}`, "x-formline-request": "1",
  });
  expect(new TextDecoder().decode(init.body)).toBe('{"title":"Strength"}');
  expect(response.status).toBe(201);
  expect(response.headers.get("location")).toBe("/api/sessions/id");
  expect(response.headers.getSetCookie()).toEqual(["formline_session=test; HttpOnly"]);
  expect(response.headers.get("cache-control")).toBe("no-store");
});

test("rejects bodies over the size limit and reports upstream connection failures", async () => {
  const fetcher = vi.fn().mockRejectedValue(new TypeError("Network unavailable"));
  vi.stubGlobal("fetch", fetcher);
  const large = await proxyApi(new Request(origin, { method: "POST", body: "a".repeat(16 * 1024 + 1) }), "/api/sessions");
  expect(large.status).toBe(413);
  expect(fetcher).not.toHaveBeenCalled();
  const unavailable = await proxyApi(new Request(origin), "/api/sessions");
  expect(unavailable.status).toBe(502);
  await expect(unavailable.json()).resolves.toMatchObject({ error: { code: "API_UNAVAILABLE" } });
});

test("routes valid auth, session and trainer endpoints to the corresponding upstream paths", async () => {
  vi.stubEnv("API_INTERNAL_URL", upstream);
  const fetcher = vi.fn().mockImplementation(() => Promise.resolve(new Response(null, { status: 204 })));
  vi.stubGlobal("fetch", fetcher);
  await auth.GET(new Request(origin), { params: Promise.resolve({ action: "me" }) });
  await sessions.PATCH(new Request(origin, { method: "PATCH" }), params([id, "status"]));
  await sessions.GET(new Request(origin), params());
  await trainers.DELETE(new Request(origin, { method: "DELETE" }), params([id]));
  expect(fetcher.mock.calls.map(([url]) => url.pathname)).toEqual([
    "/api/auth/me", `/api/sessions/${id}/status`, "/api/sessions", `/api/trainers/${id}`,
  ]);
});

test("returns not found for unsupported route combinations without forwarding them", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const invalid = await Promise.all([
    auth.GET(new Request(origin), { params: Promise.resolve({ action: "login" }) }),
    sessions.GET(new Request(origin), params([id, "summary"])),
    trainers.GET(new Request(origin), params([id, "sessions"])),
  ]);
  expect(invalid.map(({ status }) => status)).toEqual([404, 404, 404]);
  expect(fetcher).not.toHaveBeenCalled();
});
