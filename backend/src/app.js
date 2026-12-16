import express from "express";
import { createRepository } from "./repository.js";
import { sessionId, sessionInput, statusInput } from "./validation.js";

const failure = (res, status, code, message, details) =>
  res
    .status(status)
    .json({ error: { code, message, ...(details && { details }) } });
const missing = (res) => failure(res, 404, "NOT_FOUND", "Session not found.");
const sessionResponse = (res, row) =>
  row ? res.json({ data: row }) : missing(res);

function checked(schema, value) {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new ValidationError(
    result.error.issues.map(({ path, message }) => ({
      field: path.join("."),
      message,
    })),
  );
}

class ValidationError extends Error {
  constructor(details) {
    super("Check the request fields and try again.");
    this.details = details;
  }
}

export function createApp(pool) {
  const app = express();
  const sessions = createRepository(pool);
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "16kb" }));

  app.get("/health", async (_req, res) => {
    try {
      await pool.query("SELECT 1");
      res.json({ status: "ok" });
    } catch {
      failure(
        res,
        503,
        "DATABASE_UNAVAILABLE",
        "The database is unavailable. Try again shortly.",
      );
    }
  });

  const routes = express.Router();
  routes.param("id", (req, _res, next, id) => {
    req.sessionId = checked(sessionId, id);
    next();
  });
  routes.get("/", async (_req, res) =>
    res.json({ data: await sessions.list() }),
  );
  routes.get("/:id", async (req, res) =>
    sessionResponse(res, await sessions.get(req.sessionId)),
  );
  routes.post("/", async (req, res) => {
    const data = await sessions.save(checked(sessionInput, req.body));
    res.location(`/api/sessions/${data.id}`).status(201).json({ data });
  });
  routes.put("/:id", async (req, res) =>
    sessionResponse(
      res,
      await sessions.save(checked(sessionInput, req.body), req.sessionId),
    ),
  );
  routes.patch("/:id/status", async (req, res) =>
    sessionResponse(
      res,
      await sessions.setStatus(
        req.sessionId,
        checked(statusInput, req.body).status,
      ),
    ),
  );
  routes.delete("/:id", async (req, res) =>
    (await sessions.remove(req.sessionId))
      ? res.status(204).end()
      : missing(res),
  );
  app.use("/api/sessions", routes);
  app.use((_req, res) => failure(res, 404, "NOT_FOUND", "Route not found."));
  app.use((error, _req, res, _next) => {
    if (error instanceof ValidationError)
      return failure(
        res,
        400,
        "VALIDATION_ERROR",
        error.message,
        error.details,
      );
    if (error.type === "entity.parse.failed")
      return failure(res, 400, "INVALID_JSON", "Send a valid JSON body.");
    if (error.type === "entity.too.large")
      return failure(
        res,
        413,
        "BODY_TOO_LARGE",
        "Send a JSON body under 16 KB.",
      );
    if (error.status >= 400 && error.status < 500)
      return failure(
        res,
        error.status,
        "BAD_REQUEST",
        "Check the request and try again.",
      );
    console.error("Unhandled API error", {
      code: error.code,
      name: error.name,
    });
    return failure(
      res,
      500,
      "INTERNAL_ERROR",
      "The server could not complete the request. Try again.",
    );
  });
  return app;
}
