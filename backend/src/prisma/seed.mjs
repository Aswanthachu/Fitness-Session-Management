import { z } from "zod";
import { createPrisma } from "../../dist/infrastructure/database/prisma.js";
import { hashPassword } from "../../dist/modules/auth/password.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl)
  throw new Error("Set DATABASE_URL before seeding the admin account.");
const email = z
  .email()
  .max(254)
  .safeParse(process.env.SEED_ADMIN_EMAIL?.trim().toLowerCase());
if (!email.success)
  throw new Error("Set SEED_ADMIN_EMAIL to a valid email address.");
const password = process.env.SEED_ADMIN_PASSWORD;
if (!password || password.length < 12 || password.length > 128) {
  throw new Error(
    "Set SEED_ADMIN_PASSWORD to a password between 12 and 128 characters.",
  );
}

const db = createPrisma(databaseUrl);
try {
  const { count } = await db.authAccount.createMany({
    data: {
      email: email.data,
      role: "admin",
      passwordHash: await hashPassword(password),
    },
    skipDuplicates: true,
  });
  if (count === 1) {
    console.log("Created the admin account.");
  } else {
    const existing = await db.authAccount.findUnique({
      where: { email: email.data },
      select: { role: true },
    });
    if (existing?.role !== "admin")
      throw new Error(
        "The email already belongs to a non-admin account. Choose another email.",
      );
    console.log(
      "The admin account already exists. Its password was not changed.",
    );
  }
} finally {
  await db.$disconnect();
}
