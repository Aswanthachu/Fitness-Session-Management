import { pathToFileURL } from "node:url";
import { createApp } from "./app.ts";
import { createPrisma } from "./infrastructure/database/prisma.ts";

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
