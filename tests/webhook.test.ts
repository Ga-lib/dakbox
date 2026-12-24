import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { db } from "@/db";
import { form, submission, webhookDelivery } from "@/db/schema";
import { newId } from "@/lib/ids";
import { deliverWebhook, signWebhook } from "@/lib/webhooks";
import { newCustomer } from "./helpers";

async function deliver(webhookUrl: string) {
  const c = await newCustomer("pro");
  await db.update(form).set({ webhookUrl }).where(eq(form.id, c.form.id));
  const id = newId("msg");
  await db.insert(submission).values({ id, formId: c.form.id, workspaceId: c.ws.id, data: { a: "b" } });
  await deliverWebhook(id);
  return (await db.select().from(webhookDelivery).where(eq(webhookDelivery.submissionId, id)))[0];
}

it("signs the time together with the body", () => {
  expect(signWebhook("secret", "{}", 1)).toMatch(/^t=1,v1=[0-9a-f]{64}$/);
  expect(signWebhook("secret", "{}", 1)).not.toBe(signWebhook("secret", "{}", 2));
});

// These two need the open internet, so they only run in CI.
// The retry covers short network problems on the test machine.
describe.runIf(process.env.NETWORK_TESTS === "1")("over the network", { retry: 2 }, () => {
  it("reaches a public server, tries three times and records the answer", async () => {
    const result = await deliver("https://api.github.com/this-page-does-not-exist");
    expect(result).toMatchObject({ status: "failed", attempts: 3 });
    expect(result.responseCode).toBeGreaterThanOrEqual(400);
  });
  it("refuses a public name that points to a private address", async () => {
    expect(await deliver("https://localtest.me/")).toMatchObject({ status: "failed", responseCode: null, error: "Address is not public" });
  });
});
