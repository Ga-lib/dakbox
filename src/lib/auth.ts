import "server-only";
import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import * as schema from "@/db/schema";
import { emailEnabled, sendEmail } from "./email";
import { appUrl, authSecret } from "./env";
import { createWorkspace } from "./workspaces";

export const auth = betterAuth({
  appName: "Dakbox",
  baseURL: appUrl,
  secret: authSecret,
  telemetry: { enabled: false },
  database: drizzleAdapter(db, { provider: "pg", schema }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: emailEnabled
      ? async ({ user, url }) => {
          await sendEmail(user.email, "Reset your Dakbox password",
            `Hello ${user.name},\n\nOpen this link to choose a new password. It works for one hour.\n\n${url}\n\nIf you did not ask for this, ignore this email.`);
        }
      : undefined,
  },
  user: {
    additionalFields: {
      // input: false means nobody can set these through the sign-up form.
      role: { type: "string", input: false, defaultValue: "user" },
      suspendedAt: { type: "date", input: false, required: false },
    },
  },
  session: { expiresIn: 60 * 60 * 24 * 14, updateAge: 60 * 60 * 24 },
  rateLimit: {
    enabled: process.env.NODE_ENV === "production" && process.env.E2E !== "1",
    storage: "database",
    window: 60,
    max: 60,
    customRules: {
      "/sign-in/email": { window: 300, max: 10 },
      "/sign-up/email": { window: 3600, max: 10 },
      "/request-password-reset": { window: 3600, max: 5 },
    },
  },
  advanced: { ipAddress: { ipAddressHeaders: ["cf-connecting-ip", "x-forwarded-for"] } },
  databaseHooks: {
    user: { create: { after: async (user) => { await createWorkspace(user); } } },
    session: {
      create: {
        before: async (session) => {
          const [owner] = await db.select({ suspendedAt: schema.user.suspendedAt })
            .from(schema.user).where(eq(schema.user.id, session.userId));
          if (owner?.suspendedAt) throw new APIError("FORBIDDEN", { message: "This account is suspended." });
        },
      },
    },
  },
  plugins: [nextCookies()],
});
