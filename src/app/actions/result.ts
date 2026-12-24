import { z } from "zod";

export type ActionResult = { ok?: string; error?: string; secret?: string } | null;

export const firstIssue = (error: z.ZodError): ActionResult => ({ error: error.issues[0].message });

export const nameField = (label: string) =>
  z.string({ error: `Enter ${label}.` }).trim().min(1, `Enter ${label}.`).max(80, "Use at most 80 characters.");
