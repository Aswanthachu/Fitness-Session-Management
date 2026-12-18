import type { Express } from "express";
import { requireSameOriginRequest, type createAuthController } from "../controller/authController.ts";

export function registerAuthRoutes(app: Express, auth: ReturnType<typeof createAuthController>) {
  app.post("/api/auth/login", requireSameOriginRequest, auth.limit, auth.login);
  app.get("/api/auth/me", auth.me);
  app.post("/api/auth/logout", requireSameOriginRequest, auth.logout);
}
