# Decisions

**Hold messages over the limit instead of refusing them.** Refusing would lose a customer's message, and the shop owner would never know. Held messages show that they exist but not what they say. The allowance is 20%, so the feature cannot be used as a free bigger plan.

**Calendar months for usage, own dates for payments.** Every workspace's count starts again on the 1st (UTC). It is easy to explain, and usage stays correct when a plan changes in the middle of a payment period.

**A built-in test provider.** Stripe does not open accounts in every country, and a demo that needs a real card is not a demo. The test provider signs its events and sends them through the same code as Stripe, so the plan logic is the same for both.

**Rate limits in PostgreSQL.** One upsert per request is fast enough here and saves running Redis. The counters are deleted by the daily job.

**A private workspace for each demo visitor.** A shared demo fills with other people's text. Demo accounts cannot send webhooks, see only sample customers in the admin pages, and are deleted after a day.

**The daily job has a public address without a secret.** It only does what is already due and runs at most once an hour, so calling it early changes nothing. A scheduled GitHub Action calls it.

**Suspending a user does not stop their forms.** Visitors of their website did nothing wrong, and the messages are there if the account is restored.

**CSP allows inline scripts.** Next.js needs them unless every page is rendered with a nonce. All output is escaped by React, and scripts, styles and connections from other sites are blocked.

**A monthly text limit next to the message limit.** Upgrades are free in test mode, so message counts alone would let one person fill a small database. The text limit counts spam too.

**Suspending a user stops their API keys.** It also ends their sign-ins and notifications.
