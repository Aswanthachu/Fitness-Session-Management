import { createPrisma } from "../../dist/helper/db/prisma.js";
import { seedAdmin } from "../../dist/prisma/seed-admin.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl)
  throw new Error("Set DATABASE_URL before seeding the admin account.");

const db = createPrisma(databaseUrl);
try {
  await seedAdmin(db, process.env);
} finally {
  await db.$disconnect();
}
