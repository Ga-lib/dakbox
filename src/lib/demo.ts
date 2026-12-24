import "server-only";
import { count, eq } from "drizzle-orm";
import { db } from "@/db";
import { form, submission, usage, user, workspace } from "@/db/schema";
import { auth } from "./auth";
import { newId, newSecret } from "./ids";
import { usagePeriod } from "./plans";

const MAX_DEMOS = 300;
const HOUR = 3_600_000;

const INBOX: [formIndex: 0 | 1, hoursAgo: number, status: "new" | "read" | "spam", data: Record<string, string>][] = [
  [0, 1.2, "new", { name: "Farhana Akter", email: "farhana@example.com", message: "Do you ship the green ceramic mugs to Sylhet? I need six of them before the 5th." }],
  [0, 4.5, "new", { name: "Daniel Okafor", email: "daniel@example.com", message: "My order arrived with one broken plate. I can send a photo. What should I do next?" }],
  [1, 9, "new", { company: "Green Leaf Café", email: "orders@example.com", quantity: "40 cups", message: "We would like a price for cups with our logo." }],
  [0, 26, "read", { name: "Mei Tanaka", email: "mei@example.com", message: "Is the workshop on Saturday open to beginners?" }],
  [0, 31, "spam", { name: "Rank Booster", email: "sales@example.net", message: "Cheap SEO services and backlinks! www.example.net" }],
  [1, 52, "read", { company: "Hotel Meghna", email: "purchase@example.com", quantity: "120 plates", message: "Please send your catalogue and delivery time." }],
  [0, 70, "read", { name: "Tanvir Hasan", email: "tanvir@example.com", message: "Can I change the delivery address? I ordered this morning." }],
  [0, 98, "read", { name: "Laura Weiss", email: "laura@example.com", message: "The blue glaze is beautiful. Will it be back in stock?" }],
];

/** Gives a visitor a private workspace of their own, close to its monthly limit. It is deleted after a day. */
export async function createDemo(headers: Headers, letter?: string) {
  const [{ n }] = await db.select({ n: count() }).from(user).where(eq(user.role, "demo"));
  if (n >= MAX_DEMOS) return false;

  const { user: visitor } = await auth.api.signUpEmail({
    headers,
    body: { name: "Demo visitor", email: `${newId("demo")}@demo.example`, password: newSecret("demo") },
  });
  const now = Date.now();
  await db.transaction(async (tx) => {
    await tx.update(user).set({ role: "demo" }).where(eq(user.id, visitor.id));
    const [ws] = await tx.update(workspace).set({ name: "Mitti Ceramics", isDemo: true })
      .where(eq(workspace.ownerId, visitor.id)).returning();
    const forms = [
      { id: newId("f", 12), workspaceId: ws.id, name: "Contact page", webhookSecret: newSecret("whsec"), createdAt: new Date(now - 700 * HOUR) },
      { id: newId("f", 12), workspaceId: ws.id, name: "Wholesale requests", webhookSecret: newSecret("whsec"), createdAt: new Date(now - 600 * HOUR) },
    ];
    await tx.insert(form).values(forms);

    const row = (formIndex: number, hoursAgo: number, status: "new" | "read" | "spam", data: Record<string, string>) => ({
      id: newId("msg"), workspaceId: ws.id, formId: forms[formIndex].id, status, data,
      origin: "https://mitti-ceramics.example", createdAt: new Date(now - hoursAgo * HOUR),
    });
    const rows = INBOX.map((entry) => row(...entry));
    // Older messages, so the chart and the search have something to work with.
    for (let i = 0; i < 40; i++) {
      const [formIndex, , , data] = INBOX[[0, 2, 3, 5, 6, 7][i % 6]];
      rows.push(row(formIndex, 100 + i * 14 + (i % 5) * 9, "read", data));
    }
    if (letter) rows.unshift(row(0, 0, "new", { name: "You", message: letter.slice(0, 500) }));
    await tx.insert(submission).values(rows);
    await tx.insert(usage).values({ workspaceId: ws.id, period: usagePeriod(), count: 48 });
  });
  return true;
}
