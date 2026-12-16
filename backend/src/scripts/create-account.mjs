import { z } from "zod";
import { createPrisma } from "../../dist/infrastructure/database/prisma.js";
import { hashPassword } from "../../dist/modules/auth/password.js";

const [emailArg, roleArg] = process.argv.slice(2);
const email = z.email().parse(emailArg?.trim().toLowerCase());
const role = z.enum(["admin", "viewer"]).parse(roleArg);
if (!process.env.DATABASE_URL)
  throw new Error("Set DATABASE_URL before creating an account.");
if (process.stdin.isTTY)
  throw new Error(
    "Pass the password on standard input, not as a command argument.",
  );
let input = "";
process.stdin.setEncoding("utf8");
for await (const chunk of process.stdin) {
  input += chunk;
  if (input.length > 130)
    throw new Error("Use a password between 12 and 128 characters.");
}
const password = input.replace(/\r?\n$/, "");
if (password.length < 12 || password.length > 128)
  throw new Error("Use a password between 12 and 128 characters.");
const db = createPrisma(process.env.DATABASE_URL);
try {
  await db.authAccount.create({
    data: { email, role, passwordHash: await hashPassword(password) },
  });
  console.log(`Created ${role} account.`);
} finally {
  await db.$disconnect();
}
