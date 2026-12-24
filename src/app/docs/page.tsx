import type { ReactNode } from "react";
import { CopyButton } from "@/components/forms";
import { SiteFooter, SiteHeader } from "@/components/shell";
import { appUrl } from "@/lib/env";
import { PLAN_LIST } from "@/lib/plans";
import { getUser } from "@/lib/session";

export const metadata = { title: "Docs", description: "Send forms to Dakbox, read messages through the API and receive signed webhooks." };

function Code({ children }: { children: string }) {
  return (
    <div className="relative mt-3">
      <pre className="code overflow-x-auto rounded-lg bg-ink p-4 pr-24 text-[#dfe7f3]" tabIndex={0}><code>{children}</code></pre>
      <div className="absolute top-2 right-2"><CopyButton text={children} /></div>
    </div>
  );
}

const Section = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
  <section id={id} className="mt-12 [&_p]:mt-3 [&_p]:max-w-[68ch]"><h2 className="text-2xl">{title}</h2>{children}</section>
);

const TOC = [["send", "Send a form"], ["script", "Send with JavaScript"], ["spam", "Stop spam"], ["api", "API"], ["webhooks", "Webhooks"], ["limits", "Limits and errors"]];
const ENDPOINTS = [
  ["GET", "/forms", "List your forms"],
  ["POST", "/forms", "Create a form: { \"name\": \"Contact\" }"],
  ["GET", "/forms/{id}/messages", "List messages. Options: status, search, limit, cursor"],
  ["PATCH", "/messages/{id}", "Change a status: { \"status\": \"read\" }"],
  ["DELETE", "/messages/{id}", "Delete a message"],
  ["GET", "/usage", "This month's usage and limits"],
];

export default async function Docs() {
  return (
    <>
      <SiteHeader signedIn={Boolean(await getUser())} />
      <main className="mx-auto grid max-w-6xl gap-10 px-4 py-8 md:px-8 lg:grid-cols-[12rem_minmax(0,1fr)]">
        <nav aria-label="On this page" className="lg:sticky lg:top-8 lg:self-start">
          <ul className="flex flex-wrap gap-x-5 gap-y-1 lg:grid">
            {TOC.map(([id, label]) => <li key={id}><a className="inline-block py-1 text-soft hover:text-ink hover:underline" href={`#${id}`}>{label}</a></li>)}
          </ul>
        </nav>
        <div className="min-w-0">
          <h1 className="display text-4xl">Docs</h1>
          <Section id="send" title="Send a form">
            <p>Set your form&rsquo;s address as the action. Every field with a name is saved.</p>
            <Code>{`<form method="post" action="${appUrl}/f/YOUR_FORM_ID">
  <label>Email <input type="email" name="email" required></label>
  <label>Message <textarea name="message" required></textarea></label>
  <button>Send</button>
</form>`}</Code>
            <p>Visitors then see a short thank-you page. You can choose your own page in the form&rsquo;s settings.</p>
          </Section>
          <Section id="script" title="Send with JavaScript">
            <p>Send JSON and you get JSON back, so the visitor stays on your page.</p>
            <Code>{`const response = await fetch("${appUrl}/f/YOUR_FORM_ID", {
  method: "POST",
  headers: { "content-type": "application/json" },
  body: JSON.stringify({ email, message }),
});
if (!response.ok) {
  const { error } = await response.json();
  alert(error.message);
}`}</Code>
          </Section>
          <Section id="spam" title="Stop spam">
            <p>Add this hidden field. People never see it, but simple bots fill it in, and those messages go to the spam folder. Messages full of links go there too.</p>
            <Code>{`<input type="text" name="_gotcha" tabindex="-1" autocomplete="off" hidden>`}</Code>
            <p>In the settings you can also accept messages from one website only.</p>
          </Section>
          <Section id="api" title="API">
            <p>Create a key on the API keys page and send it with every request. The full description is in <a className="link" href="/api/v1/openapi.json">openapi.json</a>, which Postman and other tools can open.</p>
            <Code>{`curl "${appUrl}/api/v1/forms/YOUR_FORM_ID/messages?limit=10" \\
  -H "Authorization: Bearer dk_YOUR_KEY"`}</Code>
            <div className="card mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="API endpoints">
              <table className="table"><thead><tr><th>Method</th><th>Path</th><th>What it does</th></tr></thead>
                <tbody>{ENDPOINTS.map(([method, path, text]) => (
                  <tr key={method + path}><td className="code font-semibold">{method}</td><td className="code whitespace-nowrap">/api/v1{path}</td><td className="min-w-56">{text}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <p>Lists come newest first. Pass <code className="code">next_cursor</code> back as <code className="code">cursor</code> to get the next page.</p>
          </Section>
          <Section id="webhooks" title="Webhooks">
            <p>On Pro and Business, Dakbox can send each new message to your server. It tries up to three times within about 12 seconds. Check the signature before you trust the content:</p>
            <Code>{`import { createHmac, timingSafeEqual } from "node:crypto";

// header: Dakbox-Signature: t=1767225600,v1=5f2c...
function isFromDakbox(rawBody, header, secret) {
  const { t, v1 } = Object.fromEntries(header.split(",").map((part) => part.split("=")));
  if (Math.abs(Date.now() / 1000 - Number(t)) > 300) return false; // older than 5 minutes
  const expected = createHmac("sha256", secret).update(\`\${t}.\${rawBody}\`).digest();
  const given = Buffer.from(v1, "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}`}</Code>
          </Section>
          <Section id="limits" title="Limits and errors">
            <p>Every error has the same shape: a code for your program and a sentence for people.</p>
            <Code>{`{ "error": { "code": "rate_limited", "message": "Too many requests. Wait and try again." } }`}</Code>
            <div className="card mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Limits by plan">
              <table className="table"><thead><tr><th>Plan</th><th>API calls a minute</th><th>Messages a month</th></tr></thead>
                <tbody>{PLAN_LIST.map((plan) => <tr key={plan.id}><td>{plan.name}</td><td className="num">{plan.apiPerMinute}</td><td className="num">{plan.messages.toLocaleString("en")}</td></tr>)}</tbody>
              </table>
            </div>
            <p>One visitor can send 10 messages a minute to a form. A message can have 50 fields and 64 KB. All text of one month together can be 1 MB on Free, 10 MB on Pro and 40 MB on Business. Files are not supported.</p>
          </Section>
        </div>
      </main>
      <SiteFooter />
    </>
  );
}
