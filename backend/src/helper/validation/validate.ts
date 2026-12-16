import type { ZodType } from "zod";

export class ValidationError extends Error {
  readonly details: { field: string; message: string }[];

  constructor(details: { field: string; message: string }[]) {
    super("Check the request fields and try again.");
    this.details = details;
  }
}

export function validate<T>(schema: ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (result.success) return result.data;
  throw new ValidationError(
    result.error.issues.map(({ path, message }) => ({
      field: path.join("."),
      message,
    })),
  );
}
