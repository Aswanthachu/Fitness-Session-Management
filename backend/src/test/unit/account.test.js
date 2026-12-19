import assert from "node:assert/strict";
import { test } from "node:test";
import { hashPassword, verifyPassword } from "../../../dist/helper/auth/password.js";
import { createPrisma } from "../../../dist/helper/db/prisma.js";
import { seedAdmin } from "../../../dist/prisma/seed-admin.js";

const password = "local-test-password-only";

test("stores distinct salted password hashes and verifies only the matching password", async () => {
  const [first, second] = await Promise.all([hashPassword(password), hashPassword(password)]);
  assert.notEqual(first, second);
  assert.match(first, /^scrypt:[a-f0-9]{48}:[a-f0-9]{128}$/);
  assert.equal(await verifyPassword(password, first), true);
  assert.equal(await verifyPassword("different password", first), false);
  assert.equal(await verifyPassword(password, "invalid stored hash"), false);
  assert.equal(await verifyPassword(password), false);
});

test("rejects invalid database pool sizes before connecting", () => {
  for (const value of [0, -1, 1.5, NaN])
    assert.throws(() => createPrisma("postgresql://localhost/example", value), /positive integer/);
});

test("rejects invalid seed credentials before accessing the database", async () => {
  const db = { get authAccount() { assert.fail("Database must not be accessed"); } };
  await assert.rejects(seedAdmin(db, { SEED_ADMIN_EMAIL: "invalid" }), /valid email/);
  await assert.rejects(seedAdmin(db, { SEED_ADMIN_EMAIL: "test@example.com", SEED_ADMIN_PASSWORD: "short" }), /12 and 128/);
});
