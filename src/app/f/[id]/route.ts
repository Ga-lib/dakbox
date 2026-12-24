import { after } from "next/server";
import { appUrl } from "@/lib/env";
import { findForm, IntakeError, parseMessage, saveMessage } from "@/lib/intake";
import { clientIp, hit } from "@/lib/limits";
import { PLANS } from "@/lib/plans";
import { notifyWorkspace } from "@/lib/push";
import { deliverWebhook } from "@/lib/webhooks";

const CORS = {
  "access-control-allow-origin": "*",
  "access-control-allow-methods": "POST, OPTIONS",
  "access-control-allow-headers": "content-type, accept",
  "access-control-max-age": "86400",
};

export function OPTIONS() {
  return new Response(null, { status: 204, headers: CORS });
}

/** Someone opened the form address in a browser. */
export async function GET() {
  return Response.redirect(`${appUrl}/docs#send`, 302);
}

/** The public address that customers put in their HTML forms. */
export async function POST(request: Request, { params }: RouteContext<"/f/[id]">) {
  // Scripts ask for JSON. A plain HTML form gets a page.
  const wantsJson = (request.headers.get("accept") ?? "").includes("application/json")
    || (request.headers.get("content-type") ?? "").includes("application/json");
  try {
    const { id } = await params;
    const found = await findForm(id);
    if (!found) throw new IntakeError(404, "form_not_found", "There is no form at this address.");
    const ip = clientIp(request.headers);
    const [perVisitor, perForm] = await Promise.all([hit(`f:${id}:${ip}`, 10, 60), hit(`f:${id}`, 120, 60)]);
    if (!perVisitor.ok || !perForm.ok) throw new IntakeError(429, "slow_down", "Too many messages at once. Try again in a minute.");
    if (!found.form.active) throw new IntakeError(403, "form_closed", "This form does not accept messages right now.");
    const origin = request.headers.get("origin");
    if (found.form.allowedOrigin && origin !== found.form.allowedOrigin) {
      throw new IntakeError(403, "origin_not_allowed", "This form does not accept messages from this website.");
    }
    const message = await parseMessage(request);
    const saved = await saveMessage(found, message, origin);
    if (saved.status === "new" && !saved.held && found.form.webhookUrl && PLANS[found.plan].webhooks && !found.isDemo) {
      after(() => deliverWebhook(saved.id));
    }
    if (saved.status === "new" && !saved.held) {
      after(() => notifyWorkspace(found.form, saved.id, message.data));
    }
    // A sender learns nothing about spam filing or limits: both look like success.
    if (wantsJson) return Response.json({ ok: true, id: saved.id }, { status: 201, headers: CORS });
    return Response.redirect(found.form.redirectUrl ?? `${appUrl}/thanks`, 303);
  } catch (error) {
    if (!(error instanceof IntakeError)) console.error("Message intake failed", error);
    const known = error instanceof IntakeError ? error : new IntakeError(500, "server_error", "Something went wrong. Try again.");
    if (wantsJson) {
      return Response.json({ error: { code: known.code, message: known.message } }, { status: known.status, headers: CORS });
    }
    return Response.redirect(`${appUrl}/thanks?problem=${known.code}`, 303);
  }
}
