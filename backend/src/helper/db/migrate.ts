import { readdir, readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { Pool } from "pg";

const directory = new URL("../../../migrations/", import.meta.url);

export async function migrate(pool: Pool) {
  const db = await pool.connect();
  try {
    await db.query("BEGIN");
    await db.query("SELECT pg_advisory_xact_lock(25741108)");
    await db.query(
      "CREATE TABLE IF NOT EXISTS schema_migrations (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())",
    );
    const applied = new Set(
      (
        await db.query<{ filename: string }>(
          "SELECT filename FROM schema_migrations",
        )
      ).rows.map(({ filename }) => filename),
    );
    for (const file of (await readdir(directory))
      .filter((name) => /^\d+_.+\.sql$/.test(name))
      .sort()) {
      if (applied.has(file)) continue;
      await db.query(await readFile(new URL(file, directory), "utf8"));
      await db.query("INSERT INTO schema_migrations(filename) VALUES ($1)", [
        file,
      ]);
    }
    await db.query("COMMIT");
  } catch (error) {
    await db.query("ROLLBACK");
    throw error;
  } finally {
    db.release();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  if (!process.env.DATABASE_URL)
    throw new Error("Set DATABASE_URL before running migrations.");
  const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    connectionTimeoutMillis: 5000,
  });
  try {
    await migrate(pool);
    console.log("Database migrations are current.");
  } finally {
    await pool.end();
  }
}
