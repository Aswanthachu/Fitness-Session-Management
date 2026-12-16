import { Router, type Express } from "express";
import type { Pool } from "pg";
import { createSessionController } from "../src/controller/sessionController.ts";
import { createRepository } from "../src/repo/sessionRepo.ts";
import { failure } from "../src/helper/httpErrors.ts";

export function registerRoutes(app: Express, pool: Pool) {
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

  const sessions = createSessionController(createRepository(pool));
  const router = Router();
  router.get("/", sessions.list);
  router.get("/:id", sessions.get);
  router.post("/", sessions.create);
  router.put("/:id", sessions.update);
  router.patch("/:id/status", sessions.updateStatus);
  router.delete("/:id", sessions.remove);
  app.use("/api/sessions", router);
}
