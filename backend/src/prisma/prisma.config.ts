import { defineConfig } from "prisma/config";

export default defineConfig({
  schema: "schema.prisma",
  migrations: { path: "migrations", seed: "node src/prisma/seed.mjs" },
  datasource: { url: process.env.DATABASE_URL },
});
