import "server-only";
import { eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { apiKey, user, workspace } from "@/db/schema";
import { sha256 } from "./ids";
import { hit } from "./limits";
import { PLANS } from "./plans";
import type { Workspace } from "./workspaces";

export class ApiError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) { super(message); }
}

const errorBody = (code: string, message: string) => ({ error: { code, message } });

/** Wraps a route with key checks, a rate limit for the plan, and one error format. */
export function apiRoute<P>(handler: (ctx: { request: Request; workspace: Workspace; params: P }) => Promise<unknown>, okStatus = 200) {
  return async (request: Request, context: { params: Promise<P> }) => {
    const headers: Record<string, string> = { "cache-control": "no-store" };
    try {
      const key = request.headers.get("authorization")?.match(/^Bearer (dk_[\w-]{20,60})$/)?.[1];
      if (!key) throw new ApiError(401, "missing_key", "Send your key as: Authorization: Bearer dk_...");
      const [row] = await db.select({ workspace, keyId: apiKey.id, suspendedAt: user.suspendedAt }).from(apiKey)
        .innerJoin(workspace, eq(workspace.id, apiKey.workspaceId))
        .innerJoin(user, eq(user.id, workspace.ownerId)).where(eq(apiKey.hash, sha256(key)));
      if (!row) throw new ApiError(401, "invalid_key", "This API key does not exist or was deleted.");
      if (row.suspendedAt) throw new ApiError(403, "account_suspended", "The owner of this workspace is suspended.");

      const limit = await hit(`api:${row.workspace.id}`, PLANS[row.workspace.plan].apiPerMinute, 60);
      headers["x-ratelimit-limit"] = String(limit.limit);
      headers["x-ratelimit-remaining"] = String(limit.remaining);
      headers["x-ratelimit-reset"] = String(limit.resetSeconds);
      if (!limit.ok) {
        headers["retry-after"] = String(limit.resetSeconds);
        throw new ApiError(429, "rate_limited", "Too many requests. Wait and try again.");
      }
      // Written at most once a minute, to save a write on every call.
      await db.update(apiKey).set({ lastUsedAt: new Date() })
        .where(sql`${apiKey.id} = ${row.keyId} and (${apiKey.lastUsedAt} is null or ${apiKey.lastUsedAt} < now() - interval '1 minute')`);

      const body = await handler({ request, workspace: row.workspace, params: await context.params });
      if (body === undefined) return new Response(null, { status: 204, headers });
      return Response.json(body, { status: okStatus, headers });
    } catch (error) {
      if (error instanceof ApiError) return Response.json(errorBody(error.code, error.message), { status: error.status, headers });
      console.error("API request failed", error);
      return Response.json(errorBody("server_error", "Something went wrong on our side."), { status: 500, headers });
    }
  };
}
