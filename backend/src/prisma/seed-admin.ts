import { z } from "zod";
import type { PrismaClient } from "../generated/prisma/client.ts";
import { hashPassword } from "../helper/auth/password.ts";

export async function seedAdmin(
  db: PrismaClient,
  env: NodeJS.ProcessEnv,
  allowLocalDemo = false,
) {
  const email = z
    .email()
    .max(254)
    .safeParse(env.SEED_ADMIN_EMAIL?.trim().toLowerCase());
  if (!email.success)
    throw new Error("Set SEED_ADMIN_EMAIL to a valid email address.");

  const password = env.SEED_ADMIN_PASSWORD;
  const localDemo =
    allowLocalDemo &&
    env.SEED_ALLOW_INSECURE_LOCAL_PASSWORD === "true" &&
    env.AUTH_SECURE_COOKIE === "false" &&
    email.data === "admin@example.com" &&
    password === "admin";
  if (!password || (!localDemo && (password.length < 12 || password.length > 128))) {
    throw new Error(
      "Set SEED_ADMIN_PASSWORD to a password between 12 and 128 characters.",
    );
  }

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
    return;
  }

  const existing = await db.authAccount.findUnique({
    where: { email: email.data },
    select: { role: true },
  });
  if (existing?.role !== "admin")
    throw new Error(
      "The email already belongs to a non-admin account. Choose another email.",
    );
  console.log("The admin account already exists. Its password was not changed.");
}
