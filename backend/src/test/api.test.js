import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { randomUUID } from "node:crypto";
import { Pool } from "pg";
import { createApp } from "../../dist/app.js";
import { hashPassword } from "../../dist/modules/auth/password.js";
import { createPrisma } from "../../dist/infrastructure/database/prisma.js";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";

const run = promisify(execFile);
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

const session = {
  title: "Strength training",
  clientName: "Taylor Reed",
  trainerName: "Morgan Lane",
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
    await legacyPool.query("INSERT INTO clients (name) VALUES ($1)", [
      "Existing client",
    ]);
    await runMigration(url, "resolve", "--applied", migration);
    await runMigration(url, "deploy");
    assert.deepEqual(
      (await legacyPool.query("SELECT name FROM clients")).rows,
      [{ name: "Existing client" }],
    );
  } finally {
    await legacyPool.end();
    await admin.query(`DROP SCHEMA IF EXISTS ${legacy} CASCADE`);
  }
});

test("serves Swagger UI and documents the generated session endpoints", async () => {
  assert.equal((await request("/api-docs/")).status, 200);
  const response = await request("/api-docs.json");
  assert.equal(response.status, 200);
  const document = await response.json();
  assert.equal(document.openapi, "3.0.0");
  assert.deepEqual(Object.keys(document.paths["/api/sessions"]).sort(), [
    "get",
    "post",
  ]);
  assert.ok(document.paths["/api/sessions/{id}/status"].patch);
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

test("health reports database readiness", async () => {
  const response = await request("/health");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "ok" });
});

test("creates, lists, reads, edits, changes status, and deletes a session", async () => {
  const created = await request("/api/sessions", "POST", session);
  assert.equal(created.status, 201);
  const { id, startsAt } = (await created.json()).data;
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
    trainerName: "Alex Lee",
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
  assert.equal((await request(path, "DELETE")).status, 204);
  assert.equal((await request(path)).status, 404);
  assert.equal((await request(path, "DELETE")).status, 404);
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
