import assert from "node:assert/strict";
import { test } from "node:test";
import { ApiError, handleError } from "../../../dist/helper/httpErrors.js";
import { validate, ValidationError } from "../../../dist/helper/validation/validate.js";
import { loginInput } from "../../../dist/request/authRequest.js";
import { sessionId, sessionInput, statusInput } from "../../../dist/request/sessionRequest.js";
import { trainerId, trainerInput } from "../../../dist/request/trainerRequest.js";

const id = "518af31c-62e8-4982-9ae6-9222c4f742e5";
const session = {
  title: " Strength ", clientName: " Avery ", trainerId: id,
  startsAt: "2031-02-18T09:30:00+05:30", durationMinutes: 45, status: "Scheduled",
};

test("normalizes names and accepts inclusive duration boundaries and explicit time zones", () => {
  for (const durationMinutes of [1, 1440]) {
    const parsed = validate(sessionInput, { ...session, durationMinutes });
    assert.deepEqual(parsed, { ...session, title: "Strength", clientName: "Avery", durationMinutes });
  }
});

test("rejects invalid schedule fields without coercing types", () => {
  for (const [field, value] of [
    ["startsAt", "2031-02-30T09:30:00Z"], ["startsAt", "2031-02-18T09:30:00"],
    ["durationMinutes", 0], ["durationMinutes", 1.5], ["durationMinutes", 1441], ["durationMinutes", "45"],
    ["trainerId", "1"], ["title", "a\0b"], ["clientName", " "], ["status", "Pending"],
  ]) {
    assert.throws(() => validate(sessionInput, { ...session, [field]: value }),
      (error) => error instanceof ValidationError && error.details.some((detail) => detail.field === field));
  }
  assert.throws(() => validate(sessionInput, { ...session, extra: true }), ValidationError);
});

test("validates IDs, status-only updates, and trainer names", () => {
  for (const schema of [sessionId, trainerId]) {
    assert.equal(validate(schema, id), id);
    assert.throws(() => validate(schema, "42"), ValidationError);
  }
  assert.deepEqual(validate(statusInput, { status: "In Progress" }), { status: "In Progress" });
  assert.throws(() => validate(statusInput, { status: "Scheduled", title: "Extra" }), ValidationError);
  assert.deepEqual(validate(trainerInput, { name: " Avery " }), { name: "Avery" });
  for (const name of [" ", "a\0b", "a".repeat(121)]) assert.throws(() => validate(trainerInput, { name }), ValidationError);
});

test("normalizes login email without trimming the password and rejects invalid credentials format", () => {
  assert.deepEqual(validate(loginInput, { email: " Admin@Example.com ", password: " hello " }), {
    email: "admin@example.com", password: " hello ",
  });
  assert.throws(() => validate(loginInput, { email: "invalid", password: "" }), (error) => {
    assert.deepEqual(error.details.map(({ field }) => field), ["email", "password"]);
    return true;
  });
});

function reply(error, headersSent = false) {
  const result = {};
  const response = {
    headersSent,
    status(status) { result.status = status; return this; },
    json(body) { result.body = body; return this; },
  };
  handleError(error, {}, response, (forwarded) => { result.forwarded = forwarded; });
  return result;
}

test("maps domain, validation, parser and body-size errors to API responses", () => {
  const details = [{ field: "trainerId", message: "Select a trainer." }];
  assert.deepEqual(reply(new ValidationError(details)), {
    status: 400,
    body: { error: { code: "VALIDATION_ERROR", message: "Check the request fields and try again.", details } },
  });
  for (const [error, status, code] of [
    [new ApiError(409, "TRAINER_IN_USE", "Trainer is assigned."), 409, "TRAINER_IN_USE"],
    [{ type: "entity.parse.failed" }, 400, "INVALID_JSON"],
    [{ type: "entity.too.large" }, 413, "BODY_TOO_LARGE"],
    [{ status: 422 }, 422, "BAD_REQUEST"],
  ]) {
    const result = reply(error);
    assert.equal(result.status, status);
    assert.equal(result.body.error.code, code);
  }
  const error = new Error("Already sent");
  assert.deepEqual(reply(error, true), { forwarded: error });
});
