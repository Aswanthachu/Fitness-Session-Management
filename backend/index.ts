import { Pool } from "pg";
import { createApp } from "./src/app.ts";

if (!process.env.DATABASE_URL)
  throw new Error("Set DATABASE_URL before starting the API.");
const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 3000,
  statement_timeout: 5000,
});
pool.on("error", (error) =>
  console.error("Database connection error", {
    code:
      "code" in error && typeof error.code === "string"
        ? error.code
        : undefined,
  }),
);
const port = Number(process.env.PORT || 4000);
const host = process.env.HOST || "127.0.0.1";
const server = createApp(pool).listen(port, host, () =>
  console.log(`Fitness API listening on ${host}:${port}.`),
);
function stop() {
  server.close(async () => {
    await pool.end();
  });
}
process.once("SIGTERM", stop);
process.once("SIGINT", stop);
