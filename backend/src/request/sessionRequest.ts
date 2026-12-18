import { z } from "zod";
import { trainerId } from "./trainerRequest.ts";

const name = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .refine((value) => !value.includes("\0"), "Remove null characters.");
export const sessionStatus = z.enum(["Scheduled", "In Progress", "Completed", "Cancelled"]);
export const sessionId = z.uuid();
export const sessionInput = z.strictObject({
  title: name,
  clientName: name,
  trainerId,
  startsAt: z.iso
    .datetime({ offset: true })
    .refine(
      (value) =>
        value.slice(0, 4) !== "0000" && Number.isFinite(Date.parse(value)),
      "Enter a valid date and time with a time zone.",
    ),
  durationMinutes: z.number().int().min(1).max(1440),
  status: sessionStatus,
});
export const statusInput = z.strictObject({ status: sessionStatus });
export type SessionInput = z.infer<typeof sessionInput>;
