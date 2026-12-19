import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { createApp } from "../../dist/index.js";
import { hashPassword } from "../../dist/helper/auth/password.js";
import { createPrisma } from "../../dist/helper/db/prisma.js";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";

const run = promisify(execFile);
function runAccountScript(email, role, input, databaseUrl) {
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, ["src/scripts/create-account.mjs", email, role], {
      env: { ...process.env, DATABASE_URL: databaseUrl },
      stdio: ["pipe", "pipe", "pipe"],
    });
    let stdout = "";
    let stderr = "";
    child.stdout.setEncoding("utf8").on("data", (chunk) => { stdout += chunk; });
    child.stderr.setEncoding("utf8").on("data", (chunk) => { stderr += chunk; });
    child.once("error", reject);
    child.once("close", (code) => resolve({ code, stdout, stderr }));
    child.stdin.end(`${input}\n`);
  });
}

const migration = "20261216000100_initial_sessions";
const runMigration = (url, ...args) =>
  run("pnpm", ["exec", "prisma", "migrate", ...args, "--config", "src/prisma/prisma.config.ts"], {
    env: { ...process.env, DATABASE_URL: url.href },
  });

const connectionString = process.env.TEST_DATABASE_URL;
assert.ok(
  connectionString,
  "Set TEST_DATABASE_URL to a disposable PostgreSQL database.",
);
const schema = `test_${randomUUID().replaceAll("-", "")}`;
const admin = new Pool({ connectionString });
const pool = new Pool({
  connectionString,
  options: `-c search_path=${schema}`,
});
const schemaUrl = new URL(connectionString);
schemaUrl.searchParams.set("schema", schema);
const prisma = createPrisma(schemaUrl.href);
let server;
let base;
let adminCookie;
let secondTrainerId;
const password = "local-test-password-only";

before(async () => {
  await admin.query(`CREATE SCHEMA ${schema}`);
  for (let attempt = 0; attempt < 2; attempt++) {
    await runMigration(schemaUrl, "deploy");
  }
  await new Promise((resolve) => {
    server = createApp(prisma, false).listen(0, "127.0.0.1", resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
  const passwordHash = await hashPassword(password);
  await prisma.authAccount.createMany({
    data: [
      { email: "admin@example.test", role: "admin", passwordHash },
      { email: "viewer@example.test", role: "viewer", passwordHash },
    ],
  });
  adminCookie = await login("admin@example.test");
  session.trainerId = await createTrainer("Morgan Lane");
  secondTrainerId = await createTrainer("Alex Lee");
});

after(async () => {
  if (server) await new Promise((resolve) => server.close(resolve));
  await prisma.$disconnect();
  await pool.end();
  try {
    await admin.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
  } finally {
    await admin.end();
  }
});

function request(
  path,
  method = "GET",
  body,
  cookie = adminCookie,
  marker = true,
) {
  const headers = new Headers();
  if (cookie) headers.set("Cookie", cookie);
  if (marker) headers.set("X-Formline-Request", "1");
  if (body !== undefined) headers.set("Content-Type", "application/json");
  return fetch(`${base}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

async function login(email) {
  const res = await request(
    "/api/auth/login",
    "POST",
    { email, password },
    null,
  );
  assert.equal(res.status, 200);
  const cookie = res.headers.get("set-cookie");
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Lax/i);
  return cookie.split(";")[0];
}

async function createTrainer(name) {
  const response = await request("/api/trainers", "POST", { name });
  assert.equal(response.status, 201);
  return (await response.json()).data.id;
}

const session = {
  title: "Strength training",
  clientName: "Taylor Reed",
  trainerId: "",
  startsAt: "2031-03-10T09:30:00+05:30",
  durationMinutes: 45,
  status: "Scheduled",
};

test("baselines an existing schema without recreating its data", async () => {
  const legacy = `${schema}_legacy`;
  const url = new URL(connectionString);
  url.searchParams.set("schema", legacy);
  const legacyPool = new Pool({
    connectionString,
    options: `-c search_path=${legacy}`,
  });
  try {
    await admin.query(`CREATE SCHEMA ${legacy}`);
    const originalSql = new URL(
      `../prisma/migrations/${migration}/migration.sql`,
      import.meta.url,
    );
    await legacyPool.query(await readFile(originalSql, "utf8"));
    const existingSessionId = randomUUID();
    await legacyPool.query("INSERT INTO clients (name) VALUES ($1)", ["Existing client"]);
    await legacyPool.query("INSERT INTO trainers (name) VALUES ($1)", ["Existing trainer"]);
    await legacyPool.query(
      `INSERT INTO sessions (id, title, client_id, trainer_id, starts_at, duration_minutes)
       SELECT $1, 'Existing session', c.id, t.id, now(), 40
       FROM clients c CROSS JOIN trainers t`,
      [existingSessionId],
    );
    await runMigration(url, "resolve", "--applied", migration);
    await runMigration(url, "deploy");
    assert.deepEqual(
      (await legacyPool.query("SELECT name FROM clients")).rows,
      [{ name: "Existing client" }],
    );
    const { rows: [assignment] } = await legacyPool.query(
      `SELECT s.id, c.name AS client, t.name AS trainer,
              pg_typeof(s.client_id)::text AS client_type,
              pg_typeof(s.trainer_id)::text AS trainer_type
       FROM sessions s JOIN clients c ON c.id = s.client_id
       JOIN trainers t ON t.id = s.trainer_id`,
    );
    assert.deepEqual(assignment, {
      id: existingSessionId,
      client: "Existing client",
      trainer: "Existing trainer",
      client_type: "uuid",
      trainer_type: "uuid",
    });
  } finally {
    await legacyPool.end();
    await admin.query(`DROP SCHEMA IF EXISTS ${legacy} CASCADE`);
  }
});

test("serves Swagger UI and documents sessions, trainers, auth, and health", async () => {
  assert.equal((await request("/api-docs/")).status, 200);
  const response = await request("/api-docs.json");
  assert.equal(response.status, 200);
  const document = await response.json();
  assert.equal(document.openapi, "3.0.0");
  assert.deepEqual(Object.keys(document.paths["/api/sessions"]).sort(), [
    "get",
    "post",
  ]);
  const expected = {
    "/api/sessions": ["get", "post"],
    "/api/sessions/{id}": ["delete", "get", "put"],
    "/api/sessions/{id}/status": ["patch"],
    "/api/trainers": ["get", "post"],
    "/api/trainers/{id}": ["delete", "put"],
    "/api/auth/login": ["post"],
    "/api/auth/me": ["get"],
    "/api/auth/logout": ["post"],
    "/health": ["get"],
  };
  assert.deepEqual(Object.keys(document.paths).sort(), Object.keys(expected).sort());
  for (const [path, methods] of Object.entries(expected)) {
    assert.deepEqual(Object.keys(document.paths[path]).sort(), methods);
  }
  assert.equal(document.components.securitySchemes.sessionCookie.name, "formline_session");
  assert.equal(document.components.parameters.FormlineRequest.name, "X-Formline-Request");
  assert.deepEqual(document.paths["/api/sessions/{id}/status"].patch.security, [{ sessionCookie: [] }]);
  assert.ok(document.paths["/api/trainers/{id}"].delete.responses[409]);
  assert.equal(document.paths["/health"].get.security, undefined);
});

test("seeds an admin without changing an existing password or promoting a viewer", async () => {
  const seed = (email, password) =>
    run("pnpm", ["seed"], {
      env: {
        ...process.env,
        DATABASE_URL: schemaUrl.href,
        SEED_ADMIN_EMAIL: email,
        SEED_ADMIN_PASSWORD: password,
      },
    });
  const email = "seeded@example.test";
  await seed("Seeded@Example.Test", password);
  await seed(email, "a-different-test-password");
  await login(email);
  await assert.rejects(
    seed("viewer@example.test", password),
    /non-admin account/,
  );
  const viewer = await prisma.authAccount.findUniqueOrThrow({
    where: { email: "viewer@example.test" },
  });
  assert.equal(viewer.role, "viewer");
});

test("sets Helmet headers on API and Swagger responses while allowing local HTTP", async () => {
  const api = await request("/api/sessions", "GET", undefined, null);
  assert.equal(api.status, 401);
  assert.equal(api.headers.get("x-content-type-options"), "nosniff");
  assert.equal(api.headers.get("x-frame-options"), "SAMEORIGIN");
  assert.equal(api.headers.get("x-powered-by"), null);
  assert.equal(api.headers.get("strict-transport-security"), null);

  const docs = await request("/api-docs/");
  assert.equal(docs.status, 200);
  const policy = docs.headers.get("content-security-policy");
  assert.match(policy, /script-src 'self'/);
  assert.doesNotMatch(policy, /upgrade-insecure-requests/);
  assert.equal((await request("/api-docs/swagger-ui-init.js")).status, 200);
});

test("health reports database readiness", async () => {
  const response = await request("/health");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
});

test("creates, lists, reads, edits, changes status, and deletes a session", async () => {
  const created = await request("/api/sessions", "POST", session);
  assert.equal(created.status, 201);
  const { id, startsAt, trainerId } = (await created.json()).data;
  assert.equal(trainerId, session.trainerId);
  assert.equal(startsAt, "2031-03-10T04:00:00.000Z");
  const path = `/api/sessions/${id}`;
  assert.equal(created.headers.get("location"), path);
  assert.equal((await (await request(path)).json()).data.id, id);
  assert.ok(
    (await (await request("/api/sessions")).json()).data.some(
      (entry) => entry.id === id,
    ),
  );

  const updated = await request(path, "PUT", {
    ...session,
    trainerId: secondTrainerId,
    startsAt: "2031-03-11T08:00:00Z",
    durationMinutes: 60,
  });
  assert.equal(updated.status, 200);
  const result = (await updated.json()).data;
  assert.equal(result.durationMinutes, 60);
  assert.equal(result.trainerName, "Alex Lee");
  for (const status of ["In Progress", "Completed", "Cancelled"]) {
    const changed = await request(`${path}/status`, "PATCH", { status });
    assert.equal(changed.status, 200);
    assert.equal((await changed.json()).data.status, status);
  }
  const { data: details } = await (await request(path)).json();
  assert.ok(details.createdAt);
  assert.deepEqual(details.history.map(({ kind }) => kind), [
    "StatusChanged", "StatusChanged", "StatusChanged", "Rescheduled", "Created",
  ]);
  const moved = details.history.find(({ kind }) => kind === "Rescheduled");
  const timeChange = moved.changes.find(({ field }) => field === "startsAt");
  assert.equal(new Date(timeChange.previous).toISOString(), "2031-03-10T04:00:00.000Z");
  assert.equal(new Date(timeChange.next).toISOString(), "2031-03-11T08:00:00.000Z");
  assert.deepEqual(moved.changes.find(({ field }) => field === "trainerName"), {
    field: "trainerName", previous: "Morgan Lane", next: "Alex Lee",
  });
  assert.deepEqual(details.history[0].changes, [{ field: "status", previous: "Completed", next: "Cancelled" }]);
  await request(`${path}/status`, "PATCH", { status: "Cancelled" });
  assert.equal((await (await request(path)).json()).data.history.length, 5);
  assert.equal((await request(path, "DELETE")).status, 204);
  assert.equal((await request(path)).status, 404);
  assert.equal((await request(path, "DELETE")).status, 404);
});

test("manages trainers on a separate authenticated route and preserves assignments", async () => {
  assert.equal((await request("/api/trainers", "GET", undefined, null)).status, 401);
  const viewer = await login("viewer@example.test");
  assert.equal((await request("/api/trainers", "GET", undefined, viewer)).status, 200);
  assert.equal((await request("/api/trainers", "POST", { name: "Blocked" }, viewer)).status, 403);
  assert.equal((await request("/api/trainers", "POST", { name: "No marker" }, adminCookie, false)).status, 403);
  assert.equal((await request("/api/trainers", "POST", { name: "Morgan Lane" })).status, 409);
  assert.equal((await request("/api/trainers/1", "DELETE")).status, 400);
  assert.equal((await request("/api/sessions", "POST", { ...session, trainerId: "1" })).status, 400);
  const trainerId = await createTrainer("Trainer fixture");
  const path = `/api/trainers/${trainerId}`;
  const futureSession = { ...session, trainerId, startsAt: new Date(Date.now() + 86_400_000).toISOString() };
  const assigned = await request("/api/sessions", "POST", futureSession);
  assert.equal(assigned.status, 201);
  const { data } = await assigned.json();
  assert.equal(data.trainerId, trainerId);
  const rename = await request(path, "PUT", { name: "Renamed fixture" });
  assert.equal(rename.status, 200);
  assert.deepEqual((await rename.json()).data, { id: trainerId, name: "Renamed fixture", futureSessionCount: 1 });
  assert.equal((await (await request(`/api/sessions/${data.id}`)).json()).data.trainerName, "Renamed fixture");
  const blocked = await request(path, "DELETE");
  assert.equal(blocked.status, 409);
  assert.equal((await blocked.json()).error.code, "TRAINER_IN_USE");
  const historical = { ...futureSession, startsAt: new Date(Date.now() - 86_400_000).toISOString() };
  assert.equal((await request(`/api/sessions/${data.id}`, "PUT", historical)).status, 200);
  const trainerList = async () => (await (await request("/api/trainers")).json()).data;
  assert.equal((await trainerList()).find(({ id }) => id === trainerId).futureSessionCount, 0);
  assert.equal((await request(path, "DELETE")).status, 204);
  assert.ok(!(await trainerList()).some(({ id }) => id === trainerId));
  assert.equal((await (await request(`/api/sessions/${data.id}`)).json()).data.trainerName, "Renamed fixture");
  assert.equal((await request(`/api/sessions/${data.id}`, "PUT", historical)).status, 200);
  assert.equal((await request(`/api/sessions/${data.id}`, "PUT", futureSession)).status, 400);
  const missing = await request("/api/sessions", "POST", futureSession);
  assert.equal(missing.status, 400);
  assert.equal((await missing.json()).error.code, "INVALID_TRAINER");
  assert.equal(await createTrainer("Renamed fixture"), trainerId);
});

test("rejects invalid date, duration, status, names, unknown fields, IDs, and malformed JSON", async () => {
  for (const invalid of [
    { startsAt: "2031-02-30T09:30:00Z" },
    { startsAt: "2031-03-10T09:30" },
    { durationMinutes: 0 },
    { durationMinutes: "45" },
    { status: "Pending" },
    { clientName: "   " },
    { title: "a\u0000b" },
    { extra: true },
  ]) {
    const response = await request("/api/sessions", "POST", {
      ...session,
      ...invalid,
    });
    assert.equal(response.status, 400, JSON.stringify(invalid));
    assert.equal((await response.json()).error.code, "VALIDATION_ERROR");
  }
  assert.equal((await request("/api/sessions/not-an-id")).status, 400);
  const badJson = await fetch(`${base}/api/sessions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Cookie: adminCookie,
      "X-Formline-Request": "1",
    },
    body: "{",
  });
  assert.equal(badJson.status, 400);
  assert.equal((await badJson.json()).error.code, "INVALID_JSON");
  assert.equal(
    (
      await request(`/api/sessions/${randomUUID()}/status`, "PATCH", {
        status: "Pending",
      })
    ).status,
    400,
  );
});

test("concurrent creates reuse named records and the database enforces constraints", async () => {
  const responses = await Promise.all(
    [1, 2].map(() => request("/api/sessions", "POST", session)),
  );
  assert.deepEqual(
    responses.map((response) => response.status),
    [201, 201],
  );
  const people = await pool.query(
    "SELECT count(*)::int AS count FROM clients WHERE name = $1",
    [session.clientName],
  );
  assert.equal(people.rows[0].count, 1);
  await assert.rejects(pool.query("UPDATE sessions SET duration_minutes = 0"), {
    code: "23514",
  });
  await assert.rejects(
    pool.query("DELETE FROM clients WHERE name = $1", [session.clientName]),
    (error) =>
      ["23001", "23503"].includes(error.code) &&
      error.constraint === "sessions_client_id_fkey",
  );
});

test("requires sign-in, prevents viewer writes, and revokes a signed-out session", async () => {
  assert.equal(
    (await request("/api/sessions", "GET", undefined, null)).status,
    401,
  );
  assert.equal(
    (
      await request(
        "/api/auth/login",
        "POST",
        { email: "admin@example.test", password: "incorrect" },
        null,
      )
    ).status,
    401,
  );
  assert.equal(
    (
      await request(
        "/api/auth/login",
        "POST",
        { email: "viewer@example.test", password },
        null,
        false,
      )
    ).status,
    403,
  );
  const viewer = await login("viewer@example.test");
  assert.equal(
    (await request("/api/sessions", "GET", undefined, viewer)).status,
    200,
  );
  assert.equal(
    (await request("/api/sessions", "POST", session, viewer)).status,
    403,
  );
  assert.equal(
    (await request("/api/sessions", "DELETE", undefined, viewer)).status,
    403,
  );
  assert.equal(
    (await (await request("/api/auth/me", "GET", undefined, viewer)).json())
      .data.role,
    "viewer",
  );
  assert.equal(
    (await request("/api/sessions", "POST", session, adminCookie, false))
      .status,
    403,
  );
  assert.equal(
    (await request("/api/auth/logout", "POST", undefined, viewer)).status,
    204,
  );
  assert.equal(
    (await request("/api/sessions", "GET", undefined, viewer)).status,
    401,
  );
});

test("creates a viewer through the account CLI and rejects short passwords", async () => {
  const email = "cli-viewer@example.test";
  const rejected = await runAccountScript(email, "viewer", "short", schemaUrl.href);
  assert.notEqual(rejected.code, 0);
  assert.match(rejected.stderr, /12 and 128/);
  const result = await runAccountScript(email, "viewer", password, schemaUrl.href);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /Created viewer account/);
  const cookie = await login(email);
  const me = await request("/api/auth/me", "GET", undefined, cookie);
  assert.deepEqual((await me.json()).data, { email, role: "viewer" });
});

test("demo seed creates fixtures and their history without duplicating them", async () => {
  const seed = () => run(process.execPath, ["src/scripts/seed-demo-sessions.mjs"], {
    env: { ...process.env, DATABASE_URL: schemaUrl.href },
  });
  assert.match((await seed()).stdout, /Added 18 demo sessions/);
  assert.match((await seed()).stdout, /Added 0 demo sessions/);
  const fixtures = await prisma.session.findMany({
    where: { title: { startsWith: "[Demo] " } },
    select: { status: true, durationMinutes: true, events: { select: { kind: true } } },
  });
  assert.equal(fixtures.length, 18);
  assert.equal(new Set(fixtures.map(({ status }) => status)).size, 4);
  assert.ok(fixtures.some(({ durationMinutes }) => durationMinutes === 1));
  assert.ok(fixtures.some(({ durationMinutes }) => durationMinutes === 1440));
  assert.ok(fixtures.every(({ events }) => events.length === 1 && events[0].kind === "Created"));
});
