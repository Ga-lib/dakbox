import { desc, eq } from "drizzle-orm";
import Link from "@/components/app-link";
import { createKey, deleteKey } from "@/app/actions/workspace";
import { ActionForm, Field, Submit } from "@/components/forms";
import { Empty, PageHead, When } from "@/components/ui";
import { db } from "@/db";
import { apiKey } from "@/db/schema";
import { requireWorkspace } from "@/lib/session";

export const metadata = { title: "API keys" };

export default async function ApiKeys() {
  const { workspace, isOwner } = await requireWorkspace();
  const keys = await db.select().from(apiKey).where(eq(apiKey.workspaceId, workspace.id)).orderBy(desc(apiKey.createdAt));
  return (
    <>
      <PageHead title="API keys">A key lets your own programs read messages and manage forms. See the <Link className="link" href="/docs#api">API docs</Link>.</PageHead>
      <div className="grid max-w-3xl gap-5">
        {keys.length ? (
          <ul className="card divide-y divide-line">
            {keys.map((key) => (
              <li key={key.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5">
                <div className="min-w-0">
                  <p className="font-semibold break-words">{key.name} <code className="code ml-1 font-normal text-soft">{key.prefix}…</code></p>
                  <p className="text-soft">{key.lastUsedAt ? <>Last used <When date={key.lastUsedAt} time /></> : "Never used"}</p>
                </div>
                {isOwner && <form action={deleteKey}><input type="hidden" name="id" value={key.id} /><Submit className="btn btn-bad btn-small">Delete<span className="sr-only"> {key.name}</span></Submit></form>}
              </li>
            ))}
          </ul>
        ) : <Empty title="No keys yet">{isOwner ? "Create one below when a program needs access." : "The workspace owner can create keys."}</Empty>}
        {isOwner && (
          <section className="card p-5">
            <h2 className="mb-4 text-lg">New key</h2>
            <ActionForm action={createKey}>
              <Field label="Name" name="name" maxLength={80} required placeholder="Order script" hint="So you know later what uses it." />
              <Submit className="btn btn-main justify-self-start">Create key</Submit>
            </ActionForm>
          </section>
        )}
      </div>
    </>
  );
}
