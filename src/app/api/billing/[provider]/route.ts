import { applyBillingEvent } from "@/lib/billing/core";
import { parseSandboxEvent } from "@/lib/billing/sandbox";
import { parseStripeEvent, stripeEnabled } from "@/lib/billing/stripe";

/** Receives payment events. Nothing is trusted before the signature is checked. */
export async function POST(request: Request, { params }: RouteContext<"/api/billing/[provider]">) {
  const { provider } = await params;
  const body = await request.text();
  const event =
    provider === "stripe" && stripeEnabled ? parseStripeEvent(body, request.headers.get("stripe-signature"))
    : provider === "sandbox" ? parseSandboxEvent(body, request.headers.get("sandbox-signature"))
    : undefined;
  if (event === undefined) return Response.json({ error: "Unknown provider" }, { status: 404 });
  if (event === null) return Response.json({ error: "Invalid signature" }, { status: 400 });
  if (event === "ignored") return Response.json({ result: "ignored" });
  return Response.json({ result: await applyBillingEvent(event) });
}
