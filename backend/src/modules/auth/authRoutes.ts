import type { Express, Request, RequestHandler } from "express";
import { rateLimit } from "express-rate-limit";
import { z } from "zod";
import { failure } from "../../shared/http/httpErrors.ts";
import { validate } from "../../shared/http/validate.ts";
import { sessionLifetimeMs, type AuthService } from "./authService.ts";

const cookieName = "formline_session";
const readMethods = new Set(["GET", "HEAD"]);
const loginInput = z.strictObject({
  email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
  password: z.string().min(1).max(128),
});

function readToken(req: Request) {
  const value = req.headers.cookie
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${cookieName}=`))
    ?.slice(cookieName.length + 1);
  return value && /^[A-Za-z0-9_-]{43}$/.test(value) ? value : undefined;
}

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

export function registerAuthRoutes(
  app: Express,
  auth: AuthService,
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
  app.post(
    "/api/auth/login",
    requireSameOriginRequest,
    limit,
    async (req, res) => {
      const result = await auth.signIn(
        validate(loginInput, req.body),
        readToken(req),
      );
      if (!result) {
        failure(
          res,
          401,
          "INVALID_CREDENTIALS",
          "Check your email and password.",
        );
        return;
      }
      res.cookie(cookieName, result.token, {
        ...cookies,
        maxAge: sessionLifetimeMs,
      });
      res.json({ data: result.account });
    },
  );
  app.get("/api/auth/me", async (req, res) => {
    const account = await auth.identify(readToken(req));
    if (!account) {
      failure(res, 401, "AUTH_REQUIRED", "Sign in to continue.");
      return;
    }
    res.json({ data: account });
  });
  app.post("/api/auth/logout", requireSameOriginRequest, async (req, res) => {
    await auth.signOut(readToken(req));
    res.clearCookie(cookieName, cookies).status(204).end();
  });
}

export function requireSessionAccess(auth: AuthService): RequestHandler {
  return async (req, res, next) => {
    const account = await auth.identify(readToken(req));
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
  };
}
