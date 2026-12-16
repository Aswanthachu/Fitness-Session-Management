import { createHash, randomBytes } from "node:crypto";
import type { Express, Request, RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import type { PrismaClient } from "../src/generated/prisma/client.ts";
import { verifyPassword } from "../src/helper/auth/password.ts";
import { failure } from "../src/helper/httpErrors.ts";
import { validate } from "../src/helper/validation/validate.ts";

const cookieName = "formline_session";
const lifetime = 8 * 60 * 60 * 1000;
const email = z.string().trim().toLowerCase().max(254).pipe(z.email());
const loginInput = z.strictObject({
  email,
  password: z.string().min(1).max(128),
});
const digest = (token: string) =>
  createHash("sha256").update(token).digest("hex");
const readMethods = new Set(["GET", "HEAD"]);
const requireSameOriginRequest: RequestHandler = (req, res, next) => {
  if (readMethods.has(req.method) || req.get("x-formline-request") === "1")
    next();
  else
    failure(
      res,
      403,
      "REQUEST_FORBIDDEN",
      "Send the request from the Formline dashboard.",
    );
};

function tokenHash(req: Request) {
  const value = req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? digest(value) : undefined;
}

export function registerAuthorization(
  app: Express,
  prisma: PrismaClient,
  secure: boolean,
) {
  const cookies = {
    httpOnly: true,
    secure,
    sameSite: "lax" as const,
    path: "/",
  };
  const limit = rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 12,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    skipSuccessfulRequests: true,
    handler: (_req, res) => {
      failure(res, 429, "TOO_MANY_ATTEMPTS", "Wait and try signing in again.");
    },
  });
  async function identify(req: Request) {
    const hash = tokenHash(req);
    if (!hash) return undefined;
    const row = await prisma.authSession.findUnique({
      where: { tokenHash: hash },
      select: {
        expiresAt: true,
        account: { select: { email: true, role: true } },
      },
    });
    return row && row.expiresAt > new Date() ? row.account : undefined;
  }

  app.post(
    "/api/auth/login",
    requireSameOriginRequest,
    limit,
    async (req, res) => {
      const input = validate(loginInput, req.body);
      const account = await prisma.authAccount.findUnique({
        where: { email: input.email },
      });
      const valid = await verifyPassword(input.password, account?.passwordHash);
      if (!valid || !account) {
        failure(
          res,
          401,
          "INVALID_CREDENTIALS",
          "Check your email and password.",
        );
        return;
      }
      const token = randomBytes(32).toString("base64url");
      const current = tokenHash(req);
      const now = new Date();
      await prisma.$transaction([
        prisma.authSession.deleteMany({
          where: {
            OR: [
              { expiresAt: { lte: now } },
              ...(current ? [{ tokenHash: current }] : []),
            ],
          },
        }),
        prisma.authSession.create({
          data: {
            tokenHash: digest(token),
            accountId: account.id,
            expiresAt: new Date(now.getTime() + lifetime),
          },
        }),
      ]);
      res.cookie(cookieName, token, { ...cookies, maxAge: lifetime });
      res.json({ data: { email: account.email, role: account.role } });
    },
  );
  app.get("/api/auth/me", async (req, res) => {
    const account = await identify(req);
    if (!account) {
      failure(res, 401, "AUTH_REQUIRED", "Sign in to continue.");
      return;
    }
    res.json({ data: account });
  });
  app.post("/api/auth/logout", requireSameOriginRequest, async (req, res) => {
    const hash = tokenHash(req);
    if (hash)
      await prisma.authSession.deleteMany({ where: { tokenHash: hash } });
    res.clearCookie(cookieName, cookies).status(204).end();
  });
  app.use("/api/sessions", async (req, res, next) => {
    const account = await identify(req);
    if (!account) {
      failure(res, 401, "AUTH_REQUIRED", "Sign in to continue.");
      return;
    }
    if (!readMethods.has(req.method) && account.role !== "admin") {
      failure(
        res,
        403,
        "FORBIDDEN",
        "Only an administrator can change sessions.",
      );
      return;
    }
    requireSameOriginRequest(req, res, next);
  });
}
