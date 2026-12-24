import { and, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteForm, resendWebhook, updateForm, updateMessages } from "@/app/actions/workspace";
import { ActionForm, CopyButton, Field, Submit } from "@/components/forms";
import { MarkRead, MessageList } from "@/components/inbox";
import { TestMessage } from "@/components/test-message";
import { Badge, Empty, PageHead, When } from "@/components/ui";
import { db } from "@/db";
import { form as formTable, submission, webhookDelivery } from "@/db/schema";
import { appUrl } from "@/lib/env";
import { listMessages, type Message } from "@/lib/messages";
import { PLANS } from "@/lib/plans";
import { requireWorkspace } from "@/lib/session";
import type { Workspace } from "@/lib/workspaces";

export const metadata = { title: "Form" };

type Form = typeof formTable.$inferSelect;
const FOLDERS = [["", "Inbox"], ["new", "Unread"], ["spam", "Spam"]] as const;
const one = (value: string | string[] | undefined) => (typeof value === "string" ? value : "");

/** The field that says who wrote, whatever the customer called it. */
function sender(data: Record<string, string>) {
  const key = ["name", "full_name", "fullname", "your-name", "company", "email", "phone"].find((k) => data[k]?.trim())
    ?? Object.keys(data).find((k) => /name|mail/i.test(k) && data[k].trim());
  return key ? data[key] : "No name";
}
const preview = (data: Record<string, string>) => data.message ?? Object.values(data).toSorted((a, b) => b.length - a.length)[0] ?? "";

export default async function FormPage({ params, searchParams }: PageProps<"/app/forms/[id]">) {
  const { workspace } = await requireWorkspace();
  const { id } = await params;
  const query = await searchParams;
  const [form] = await db.select().from(formTable).where(and(eq(formTable.id, id), eq(formTable.workspaceId, workspace.id)));
  if (!form) notFound();
  const tab = one(query.tab);
  return (
    <>
      <PageHead title={form.name} action={!form.active && <Badge tone="warn">Closed</Badge>} />
      <nav aria-label="Form pages" className="mb-5 flex gap-1 border-b border-line">
        {[["", "Messages"], ["setup", "Setup"], ["settings", "Settings"]].map(([key, label]) => (
          <Link
            key={key} href={`/app/forms/${id}${key ? `?tab=${key}` : ""}`} aria-current={tab === key ? "page" : undefined}
            className={`-mb-px border-b-3 px-4 py-2.5 ${tab === key ? "border-post font-semibold" : "border-transparent text-soft hover:text-ink"}`}
          >{label}</Link>
        ))}
      </nav>
      {tab === "setup" ? <Setup form={form} />
        : tab === "settings" ? <Settings form={form} workspace={workspace} />
        : <Inbox form={form} workspace={workspace} folder={one(query.show)} search={one(query.q).slice(0, 100)} cursor={one(query.after)} openId={one(query.m)} />}
    </>
  );
}

async function Inbox({ form, workspace, folder, search, cursor, openId }: {
  form: Form; workspace: Workspace; folder: string; search: string; cursor: string; openId: string;
}) {
  const status = folder === "new" || folder === "spam" ? folder : undefined;
  const { rows, next } = await listMessages({ formId: form.id, status, search, cursor, limit: 25 });
  const [open] = openId
    ? await db.select().from(submission).where(and(eq(submission.id, openId), eq(submission.formId, form.id))) : [];
  const href = (changes: Record<string, string>) => {
    const values = Object.entries({ show: folder, q: search, after: cursor, ...changes }).filter(([, value]) => value);
    return `/app/forms/${form.id}${values.length ? `?${new URLSearchParams(values)}` : ""}`;
  };
  const heldText = "Locked until you upgrade";
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <div className="flex gap-1" role="group" aria-label="Folder">
          {FOLDERS.map(([key, label]) => (
            <Link key={key} href={href({ show: key, after: "", m: "" })} aria-current={folder === key ? "true" : undefined}
              className={`btn btn-small ${folder === key ? "bg-ink text-white" : "btn-plain"}`}>{label}</Link>
          ))}
        </div>
        <form className="flex min-w-52 flex-1 gap-2 sm:max-w-sm">
          {folder && <input type="hidden" name="show" value={folder} />}
          <input className="field min-h-9 py-1" type="search" name="q" defaultValue={search} aria-label="Search messages" placeholder="Search messages" />
          <button className="btn btn-plain btn-small">Search</button>
        </form>
        <a className="btn btn-plain btn-small sm:ml-auto" href={`/app/forms/${form.id}/export`} download>Download CSV</a>
      </div>
      {!rows.length && !open ? (
        search ? <Empty title="No messages match">Try a shorter word, or <Link className="link" href={href({ q: "" })}>clear the search</Link>.</Empty>
        : folder ? <Empty title={folder === "spam" ? "No spam" : "Nothing unread"}>{folder === "spam" ? "Messages that look like spam wait here. Check now and then for mistakes." : "You have read every message."}</Empty>
        : <Empty title="No messages yet"><p>Put the form&rsquo;s link in your website, or send yourself a test.</p><Link className="btn btn-main mt-5" href={`/app/forms/${form.id}?tab=setup`}>Set up the form</Link></Empty>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div className={`min-w-0 ${open ? "hidden lg:block" : ""}`}>
            <div className="card overflow-hidden">
              <MessageList folder={folder} openId={open?.id} rows={rows.map((row) => ({
                id: row.id, status: row.status, held: row.held, iso: row.createdAt.toISOString(), href: href({ m: row.id }),
                // Locked messages stay on the server. Only the fact that they exist is sent.
                from: row.held ? "Locked message" : sender(row.data).slice(0, 80), text: row.held ? heldText : preview(row.data).slice(0, 160),
                when: row.createdAt.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }),
              }))} />
            </div>
            <div className="mt-4 flex gap-3">
              {cursor && <Link className="btn btn-plain btn-small" href={href({ after: "", m: "" })}>Newest</Link>}
              {next && <Link className="btn btn-plain btn-small" href={href({ after: next, m: "" })}>Older messages</Link>}
            </div>
          </div>
          {open ? <Reader message={open} form={form} workspace={workspace} back={href({ m: "" })} />
            : <p className="card hidden px-6 py-16 text-center text-soft lg:block">Choose a message to read it here.</p>}
        </div>
      )}
    </>
  );
}

async function Reader({ message, form, workspace, back }: { message: Message; form: Form; workspace: Workspace; back: string }) {
  const backLink = <Link className="link mb-3 inline-block py-1 lg:hidden" href={back} scroll={false}>Back to the list</Link>;
  if (message.held) {
    return (
      <div>{backLink}
        <div className="card p-6">
          <h2 className="text-xl">This message is locked</h2>
          <p className="mt-2 text-soft">It arrived after you passed the limit of the {PLANS[workspace.plan].name} plan. Upgrade and it opens at once.</p>
          <Link className="btn btn-main mt-5" href="/app/billing">See the plans</Link>
        </div>
      </div>
    );
  }
  const deliveries = form.webhookUrl
    ? await db.select().from(webhookDelivery).where(eq(webhookDelivery.submissionId, message.id)).orderBy(desc(webhookDelivery.createdAt)).limit(5) : [];
  const email = message.data.email?.trim();
  const canReply = email && /^[^\s@<>?&]+@[^\s@<>?&]+$/.test(email);
  return (
    <div className="min-w-0">{backLink}
      {message.status === "new" && <MarkRead id={message.id} />}
      <article className="card">
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-line p-5">
          <div className="min-w-0">
            <h2 className="text-xl break-words">{sender(message.data)}</h2>
            <p className="mt-1 text-sm text-soft"><When date={message.createdAt} time /> UTC{message.origin && <>, from {message.origin.replace(/^https?:\/\//, "")}</>}</p>
          </div>
          {canReply && <a className="btn btn-main btn-small" href={`mailto:${email}`}>Reply by email</a>}
        </header>
        <dl className="grid gap-4 p-5">
          {Object.entries(message.data).map(([key, value]) => (
            <div key={key}>
              <dt className="text-sm font-semibold text-soft">{key}</dt>
              <dd className="mt-0.5 break-words whitespace-pre-wrap">{value}</dd>
            </div>
          ))}
        </dl>
        <form action={updateMessages} className="flex flex-wrap gap-2 border-t border-line p-4">
          <input type="hidden" name="id" value={message.id} />
          {message.status === "spam"
            ? <Submit name="action" value="read" className="btn btn-plain btn-small">Not spam</Submit>
            : <Submit name="action" value="spam" className="btn btn-plain btn-small">Move to spam</Submit>}
          <Submit name="action" value="delete" className="btn btn-bad btn-small">Delete</Submit>
        </form>
      </article>
      {form.webhookUrl && (
        <section className="card mt-4 p-5">
          <div className="flex items-center justify-between gap-3"><h3 className="text-lg">Webhook</h3>
            <form action={resendWebhook}><input type="hidden" name="id" value={message.id} /><Submit className="btn btn-plain btn-small">Send again</Submit></form>
          </div>
          {deliveries.length ? (
            <ul className="mt-3 grid gap-2">{deliveries.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center gap-2">
                <Badge tone={d.status === "delivered" ? "good" : d.status === "failed" ? "bad" : "plain"}>{d.status === "delivered" ? "Delivered" : d.status === "failed" ? "Failed" : "Sending"}</Badge>
                <span className="text-soft"><When date={d.createdAt} time />{d.error && `, ${d.error}`}{d.attempts > 1 && `, ${d.attempts} tries`}</span>
              </li>
            ))}</ul>
          ) : <p className="mt-2 text-soft">Not sent for this message.</p>}
        </section>
      )}
    </div>
  );
}

function Setup({ form }: { form: Form }) {
  const endpoint = `${appUrl}/f/${form.id}`;
  const snippet = `<form method="post" action="${endpoint}">
  <label>Name <input name="name" required></label>
  <label>Email <input type="email" name="email" required></label>
  <label>Message <textarea name="message" required></textarea></label>
  <input type="text" name="_gotcha" tabindex="-1" autocomplete="off" hidden>
  <button>Send</button>
</form>`;
  return (
    <div className="grid items-start gap-5 lg:grid-cols-[1.4fr_1fr]">
      <section className="card min-w-0 p-5">
        <h2 className="text-lg">The form&rsquo;s link</h2>
        <div className="mt-3 flex items-center gap-2 rounded-md border border-line bg-white p-2">
          <code className="code min-w-0 flex-1 overflow-x-auto px-1 whitespace-nowrap">{endpoint}</code><CopyButton text={endpoint} />
        </div>
        <div className="mt-7 flex items-center justify-between gap-3"><h2 className="text-lg">Ready-made form</h2><CopyButton text={snippet} label="Copy HTML" /></div>
        <pre className="code mt-3 overflow-x-auto rounded-lg bg-ink p-4 text-[#dfe7f3]" tabIndex={0}><code>{snippet}</code></pre>
        <p className="mt-3 text-soft">Change the fields as you like. More in the <Link className="link" href="/docs">docs</Link>.</p>
      </section>
      <section className="card p-5"><h2 className="mb-4 text-lg">Send a test</h2><TestMessage endpoint={`/f/${form.id}`} /></section>
    </div>
  );
}

function Settings({ form, workspace }: { form: Form; workspace: Workspace }) {
  const webhooks = PLANS[workspace.plan].webhooks && !workspace.isDemo;
  return (
    <div className="grid max-w-2xl gap-5">
      <section className="card p-5">
        <ActionForm action={updateForm}>
          <input type="hidden" name="id" value={form.id} />
          <Field label="Name" name="name" defaultValue={form.name} maxLength={80} required />
          <Field label="Thank-you page" name="redirectUrl" type="url" defaultValue={form.redirectUrl ?? ""} placeholder="https://example.com/thanks" hint="Where visitors go after sending. Leave it empty to use ours." />
          <Field label="Only accept messages from" name="allowedOrigin" type="url" defaultValue={form.allowedOrigin ?? ""} placeholder="https://example.com" hint="Leave it empty to accept messages from any website." />
          {webhooks
            ? <Field label="Webhook address" name="webhookUrl" type="url" defaultValue={form.webhookUrl ?? ""} placeholder="https://example.com/hooks/dakbox" hint="We send each new message here." />
            : <div><p className="font-semibold">Webhook address</p><p className="text-soft">{workspace.isDemo ? "Webhooks are switched off in the demo." : <>Part of Pro and Business. <Link className="link" href="/app/billing">See the plans</Link></>}</p></div>}
          <label className="flex items-center gap-3"><input type="checkbox" name="active" defaultChecked={form.active} className="size-5 accent-[#14213a]" />Accept new messages</label>
          <Submit className="btn btn-main justify-self-start">Save settings</Submit>
        </ActionForm>
      </section>
      {webhooks && form.webhookUrl && (
        <section className="card p-5">
          <h2 className="text-lg">Signing secret</h2>
          <p className="mt-1 text-soft">Use it on your server to check that a webhook came from us.</p>
          <div className="mt-3 flex items-center gap-2 rounded-md border border-line bg-white p-2">
            <code className="code min-w-0 flex-1 overflow-x-auto px-1 whitespace-nowrap">{form.webhookSecret}</code><CopyButton text={form.webhookSecret} />
          </div>
        </section>
      )}
      <section className="card p-5">
        <h2 className="text-lg">Delete this form</h2>
        <p className="mt-1 mb-4 text-soft">All its messages are deleted too. This cannot be undone.</p>
        <ActionForm action={deleteForm}>
          <input type="hidden" name="id" value={form.id} />
          <Field id="confirm-delete" label={`Type ${form.name} to confirm`} name="confirm" autoComplete="off" required />
          <Submit className="btn btn-bad justify-self-start">Delete form</Submit>
        </ActionForm>
      </section>
    </div>
  );
}
