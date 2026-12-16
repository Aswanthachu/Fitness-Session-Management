import { pathToFileURL } from "node:url";
import express from "express";
import { registerAuthorization } from "./routes/authRoutes.ts";
import { RegisterRoutes } from "./routes/routes.js";
import { bindSessionRepository } from "./src/controller/sessionController.ts";
import type { PrismaClient } from "./src/generated/prisma/client.ts";
import { createPrisma } from "./src/helper/db/prisma.ts";
import { failure, handleError } from "./src/helper/httpErrors.ts";
import { setupSwagger } from "./src/helper/utils/swaggerSetup.ts";
import { createRepository } from "./src/repo/sessionRepo.ts";

export function createApp(
  prisma: PrismaClient,
  secureCookies = process.env.AUTH_SECURE_COOKIE !== "false",
) {
  const app = express();
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    res.set("Cache-Control", "no-store");
    next();
  });
  app.use(express.json({ limit: "16kb" }));
  setupSwagger(app);
  app.get("/health", async (_req, res) => {
    try {
      await prisma.$queryRaw`SELECT 1`;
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
  bindSessionRepository(app, createRepository(prisma));
  registerAuthorization(app, prisma, secureCookies);
  RegisterRoutes(app);
  app.use((_req, res) => failure(res, 404, "NOT_FOUND", "Route not found."));
  app.use(handleError);
  return app;
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (!process.env.DATABASE_URL)
    throw new Error("Set DATABASE_URL before starting the API.");
  const prisma = createPrisma(
    process.env.DATABASE_URL,
    Number(process.env.DB_POOL_MAX ?? 10),
  );
  const port = Number(process.env.PORT || 4000);
  const host = process.env.HOST || "127.0.0.1";
  const server = createApp(prisma).listen(port, host, () =>
    console.log(`Fitness API listening on ${host}:${port}.`),
  );
  const stop = () =>
    server.close(() => {
      void prisma.$disconnect();
    });
  process.once("SIGTERM", stop);
  process.once("SIGINT", stop);
}
