import express from "express";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { registerRoutes } from "../routes/routes.ts";
import { failure, handleError } from "./helper/httpErrors.ts";

export function createApp(prisma: PrismaClient) {
  const app = express();
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "16kb" }));
  registerRoutes(app, prisma);
  app.use((_req, res) => failure(res, 404, "NOT_FOUND", "Route not found."));
  app.use(handleError);
  return app;
}
