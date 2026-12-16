import { createPrisma } from "./src/helper/db/prisma.ts";
import { createApp } from "./src/app.ts";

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
function stop() {
  server.close(async () => {
    await prisma.$disconnect();
  });
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
