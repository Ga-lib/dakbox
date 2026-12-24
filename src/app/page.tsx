import Link from "next/link";
import { LetterForm } from "@/components/letter-form";
import { SiteFooter, SiteHeader } from "@/components/shell";
import { Notice } from "@/components/ui";
import { formatPrice, PLAN_LIST } from "@/lib/plans";
import { getUser } from "@/lib/session";

const STEPS = [
  ["Make a form", "Give it a name. You get a link that belongs only to that form."],
  ["Put the link in your page", "Set it as the form’s action. Your HTML stays yours, with any fields you like."],
  ["Read the messages", "They arrive in one inbox. Search them, export them, or send them on to your own server."],
];

/** One message, followed from the customer to the shop owner. */
function Example() {
  return (
    <section className="mx-auto max-w-6xl px-4 pb-16 md:px-8" aria-labelledby="example">
      <h2 id="example" className="display text-3xl">Say you sell cakes</h2>
      <ol className="mt-8 grid items-stretch gap-8 lg:grid-cols-3 lg:gap-6">
        <li className="flex flex-col">
          <div className="card flex-1 p-5" aria-hidden="true">
            <p className="border-b border-line pb-2 font-semibold">Your cake shop&rsquo;s website</p>
            <p className="mt-3 text-sm text-soft">Name</p><p className="rounded border border-line bg-white px-3 py-1.5">Rina</p>
            <p className="mt-2 text-sm text-soft">Message</p><p className="rounded border border-line bg-white px-3 py-1.5">Do you make birthday cakes?</p>
            <p className="mt-3 inline-block rounded bg-ink px-4 py-1.5 text-white">Send</p>
          </div>
          <p className="mt-3"><strong>A customer writes</strong> in the contact form on your own website.</p>
        </li>
        <li className="flex flex-col">
          <div className="flex flex-1 items-center justify-center rounded-[10px] bg-post p-5" aria-hidden="true">
            <div className="w-full max-w-60 text-center text-white">
              <div className="h-5 rounded-full bg-ink" />
              <p className="mt-4 text-xl font-bold">Dakbox</p>
              <p className="mt-1">Saved. Spam sorted out.</p>
            </div>
          </div>
          <p className="mt-3"><strong>Dakbox catches it</strong> and keeps it safe, even while you sleep.</p>
        </li>
        <li className="flex flex-col">
          <div className="card flex flex-1 flex-col justify-center gap-3 p-5" aria-hidden="true">
            <div className="rounded-xl bg-ink px-4 py-3 text-white"><p className="font-semibold">Rina, Contact page</p><p>Do you make birthday cakes?</p></div>
            <p className="self-end rounded-xl bg-[#dfe9f6] px-4 py-3 text-air">Yes! For which day?</p>
          </div>
          <p className="mt-3"><strong>Your phone tells you</strong>, and you answer Rina by email.</p>
        </li>
      </ol>
    </section>
  );
}

export default async function Home({ searchParams }: PageProps<"/">) {
  const signedIn = Boolean(await getUser());
  const { deleted } = await searchParams;
  return (
    <>
      <SiteHeader signedIn={signedIn} />
      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 pt-6 pb-16 md:px-8 lg:grid-cols-[1.15fr_1fr] lg:pt-12">
          <div>
            {deleted && <Notice tone="good">Your account and everything in it is deleted.</Notice>}
            <h1 className="display text-[clamp(2.6rem,7vw,4.6rem)]">A letterbox for your website&rsquo;s forms</h1>
            <p className="mt-6 max-w-[46ch] text-lg text-soft">
              Someone fills in the contact form on your website. Dakbox catches the message and shows it in your inbox. You need no server and no programmer.
            </p>
            <div className="mt-8 flex flex-wrap items-center gap-4">
              <Link className="btn btn-main" href={signedIn ? "/app" : "/signup"}>{signedIn ? "Open your inbox" : "Create a free account"}</Link>
              <span className="text-soft">50 messages a month, free</span>
            </div>
          </div>
          <LetterForm />
        </section>

        <Example />

        <section className="border-y border-line bg-card" aria-labelledby="how">
          <div className="mx-auto grid max-w-6xl gap-10 px-4 py-16 md:px-8 lg:grid-cols-2">
            <div>
              <h2 id="how" className="display text-3xl">Working in three steps</h2>
              <ol className="mt-8 grid gap-6">
                {STEPS.map(([title, text], i) => (
                  <li key={title} className="grid grid-cols-[2.25rem_1fr] gap-3">
                    <span className="num text-2xl leading-tight font-bold text-post">{i + 1}</span>
                    <div><h3 className="text-lg">{title}</h3><p className="mt-1 max-w-[46ch] text-soft">{text}</p></div>
                  </li>
                ))}
              </ol>
            </div>
            <pre className="code self-center overflow-x-auto rounded-lg bg-ink p-5 text-[#dfe7f3]" tabIndex={0} aria-label="Example form"><code>
{`<form method="post"
      action="`}<mark className="rounded-sm bg-post px-1 py-0.5 text-white">https://dakbox…/f/your-form</mark>{`">

  <label>Email
    <input type="email" name="email">
  </label>

  <label>Message
    <textarea name="message"></textarea>
  </label>

  <button>Send</button>
</form>`}
            </code></pre>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-4 py-16 md:px-8" aria-labelledby="busy">
          <div className="grid gap-x-12 gap-y-4 lg:grid-cols-[1fr_1.15fr]">
            <h2 id="busy" className="display text-3xl">A busy week should not cost you a customer</h2>
            <div className="max-w-[60ch] text-lg text-soft">
              <p>When you pass your monthly limit, Dakbox keeps taking messages for a while: 20% on top. They wait, locked, and open the moment you upgrade.</p>
              <p className="mt-4">Spam goes to its own folder and never counts towards the limit.</p>
            </div>
          </div>
        </section>

        <section id="plans" className="mx-auto max-w-6xl px-4 md:px-8" aria-labelledby="plans-title">
          <h2 id="plans-title" className="display text-3xl">Plans</h2>
          <div className="card mt-8 grid divide-y divide-line md:grid-cols-3 md:divide-x md:divide-y-0">
            {PLAN_LIST.map((plan) => (
              <div key={plan.id} className="flex flex-col p-6">
                <h3 className="text-xl">{plan.name}</h3>
                <p className="mt-1 text-soft">{plan.blurb}</p>
                <p className="mt-5"><span className="num text-4xl font-bold">{formatPrice(plan.priceCents)}</span> <span className="text-soft">a month</span></p>
                <ul className="mt-5 grid gap-2">
                  <li><strong className="num">{plan.messages.toLocaleString("en")}</strong> messages a month</li>
                  <li><strong className="num">{plan.forms}</strong> forms</li>
                  <li>{plan.seats === 1 ? "1 person" : `Up to ${plan.seats} people`}</li>
                  <li>Messages kept {plan.retentionDays === null ? "until you delete them" : plan.retentionDays === 365 ? "for a year" : `for ${plan.retentionDays} days`}</li>
                  <li>API, {plan.apiPerMinute} calls a minute</li>
                  <li className={`mb-7 ${plan.webhooks ? "" : "text-soft"}`}>{plan.webhooks ? "Signed webhooks" : "No webhooks"}</li>
                </ul>
                <Link className={`btn mt-auto ${plan.id === "pro" ? "btn-main" : "btn-plain"}`} href={signedIn ? "/app/billing" : "/signup"}>
                  {plan.id === "free" ? "Start free" : `Choose ${plan.name}`}
                </Link>
              </div>
            ))}
          </div>
          <p className="mt-4 text-soft">Payments run in test mode on this site. You can go through every step, and no money moves.</p>
        </section>
      </main>
      <SiteFooter />
    </>
  );
}
