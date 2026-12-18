import { z } from "zod";

export const trainerId = z.uuid();
export const trainerInput = z.strictObject({
  name: z.string().trim().min(1).max(120).refine((name) => !name.includes("\0"), "Remove null characters."),
});
