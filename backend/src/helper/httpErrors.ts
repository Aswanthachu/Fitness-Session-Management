import type { ErrorRequestHandler, Response } from "express";
import { ValidationError } from "./validation/validate.ts";

export class ApiError extends Error {
  constructor(public readonly status: number, public readonly code: string, message: string) {
    super(message);
  }
}

export function failure(
  res: Response,
  status: number,
  code: string,
  message: string,
  details?: ValidationError["details"],
) {
  return res
    .status(status)
    .json({ error: { code, message, ...(details && { details }) } });
}

export const handleError: ErrorRequestHandler = (
  error: unknown,
  _req,
  res,
  next,
) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  if (error instanceof ApiError) {
    failure(res, error.status, error.code, error.message);
    return;
  }
  if (error instanceof ValidationError) {
    failure(res, 400, "VALIDATION_ERROR", error.message, error.details);
    return;
  }
  if (error && typeof error === "object") {
    const type = "type" in error ? error.type : undefined;
    const status = "status" in error ? error.status : undefined;
    if (type === "entity.parse.failed") {
      failure(res, 400, "INVALID_JSON", "Send a valid JSON body.");
      return;
    }
    if (type === "entity.too.large") {
      failure(res, 413, "BODY_TOO_LARGE", "Send a JSON body under 16 KB.");
      return;
    }
    if (typeof status === "number" && status >= 400 && status < 500) {
      failure(res, status, "BAD_REQUEST", "Check the request and try again.");
      return;
    }
    console.error("Unhandled API error", {
      code:
        "code" in error && typeof error.code === "string"
          ? error.code
          : undefined,
      name: error instanceof Error ? error.name : undefined,
    });
  } else {
    console.error("Unhandled API error", { type: typeof error });
  }
  failure(
    res,
    500,
    "INTERNAL_ERROR",
    "The server could not complete the request. Try again.",
  );
};
