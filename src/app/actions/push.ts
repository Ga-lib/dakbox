"use server";

import { and, eq } from "drizzle-orm";
import { after } from "next/server";
import { z } from "zod";
import { db } from "@/db";
import { pushDevice } from "@/db/schema";
import { hit } from "@/lib/limits";
import { addDevice, isPushService, sendTestNotification } from "@/lib/push";
import { requireSession } from "@/lib/session";

const deviceShape = z.object({
  endpoint: z.string().max(1000).refine(isPushService),
  p256dh: z.string().regex(/^[\w-]{87}=?$/),
  auth: z.string().regex(/^[\w-]{22}={0,2}$/),
});

export async function turnOnPush(input: unknown): Promise<boolean> {
  const { user, session } = await requireSession();
  const device = deviceShape.safeParse(input);
  if (!device.success || !(await hit(`push-on:${user.id}`, 10, 600)).ok) return false;
  await addDevice(user.id, session.id, device.data);
  after(() => sendTestNotification(user.id));
  return true;
}

export async function turnOffPush(endpoint: string) {
  const { user } = await requireSession();
  await db.delete(pushDevice).where(and(eq(pushDevice.endpoint, String(endpoint)), eq(pushDevice.userId, user.id)));
}

export async function isPushOn(endpoint: string): Promise<boolean> {
  const { user } = await requireSession();
  const [row] = await db.select({ id: pushDevice.id }).from(pushDevice)
    .where(and(eq(pushDevice.endpoint, String(endpoint)), eq(pushDevice.userId, user.id)));
  return Boolean(row);
}
