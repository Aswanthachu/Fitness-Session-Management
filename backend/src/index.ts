import { pathToFileURL } from "node:url";
import express from "express";
import helmet from "helmet";
import { createAuthController } from "./controller/authController.ts";
import { createTrainerController } from "./controller/trainerController.ts";
import { registerAuthRoutes } from "./routes/authRoutes.ts";
import { registerSessionRoutes } from "./routes/sessionRoutes.ts";
import { registerTrainerRoutes } from "./routes/trainerRoutes.ts";
import { createTrainerRepository } from "./repo/trainerRepo.ts";
import type { PrismaClient } from "./generated/prisma/client.ts";
import { createPrisma } from "./helper/db/prisma.ts";
import { failure, handleError } from "./helper/httpErrors.ts";
import { setupSwagger } from "./helper/utils/swaggerSetup.ts";
import { createRepository } from "./repo/sessionRepo.ts";
import { seedAdmin } from "./prisma/seed-admin.ts";

export function createApp(
  prisma: PrismaClient,
  secureCookies = process.env.AUTH_SECURE_COOKIE !== "false",
) {
  const app = express();
  app.use(helmet({
    // Keep localhost HTTP usable without relaxing the rest of the policy.
    strictTransportSecurity: secureCookies,
    contentSecurityPolicy: {
      directives: { upgradeInsecureRequests: secureCookies ? [] : null },
    },
  }));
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
  const auth = createAuthController(prisma, secureCookies);
  registerAuthRoutes(app, auth);
  registerSessionRoutes(app, auth.requireWorkspaceAccess("sessions"), createRepository(prisma));
  registerTrainerRoutes(app, auth.requireWorkspaceAccess("trainers"), createTrainerController(createTrainerRepository(prisma)));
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
  if (
    process.env.SEED_ADMIN_EMAIL !== undefined ||
    process.env.SEED_ADMIN_PASSWORD !== undefined
  ) {
    try {
      await seedAdmin(prisma, process.env, true);
    } catch (error) {
      await prisma.$disconnect();
      throw error;
    }
  }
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
