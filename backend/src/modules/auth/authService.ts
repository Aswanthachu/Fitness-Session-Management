import { createHash, randomBytes } from "node:crypto";
import type { PrismaClient } from "../../generated/prisma/client.ts";
import { verifyPassword } from "./password.ts";

export const sessionLifetimeMs = 8 * 60 * 60 * 1000;
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");

export function createAuthService(prisma: PrismaClient) {
  return {
    async signIn(
      input: { email: string; password: string },
      previousToken?: string,
    ) {
      const account = await prisma.authAccount.findUnique({
        where: { email: input.email },
      });
      const valid = await verifyPassword(input.password, account?.passwordHash);
      if (!valid || !account) return undefined;

      const token = randomBytes(32).toString("base64url");
      const now = new Date();
      await prisma.$transaction([
        prisma.authSession.deleteMany({
          where: {
            OR: [
              { expiresAt: { lte: now } },
              ...(previousToken ? [{ tokenHash: digest(previousToken) }] : []),
            ],
          },
        }),
        prisma.authSession.create({
          data: {
            tokenHash: digest(token),
            accountId: account.id,
            expiresAt: new Date(now.getTime() + sessionLifetimeMs),
          },
        }),
      ]);
      return { token, account: { email: account.email, role: account.role } };
    },
    async identify(token?: string) {
      if (!token) return undefined;
      const row = await prisma.authSession.findUnique({
        where: { tokenHash: digest(token) },
        select: {
          expiresAt: true,
          account: { select: { email: true, role: true } },
        },
      });
      return row && row.expiresAt > new Date() ? row.account : undefined;
    },
    async signOut(token?: string) {
      if (token)
        await prisma.authSession.deleteMany({
          where: { tokenHash: digest(token) },
        });
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
