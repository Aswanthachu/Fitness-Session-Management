import type { Express, RequestHandler } from "express";
import { bindSessionRepository } from "../controller/sessionController.ts";
import { RegisterRoutes } from "../generated/routes/routes.js";
import type { createRepository } from "../repo/sessionRepo.ts";

export function registerSessionRoutes(app: Express, access: RequestHandler, sessions: ReturnType<typeof createRepository>) {
  bindSessionRepository(app, sessions);
  app.use("/api/sessions", access);
  RegisterRoutes(app);
}
