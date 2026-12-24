import Link from "next/link";
import { payTestCheckout } from "@/app/actions/workspace";
import { Entry } from "@/components/entry";
import { ActionForm, Submit } from "@/components/forms";
import { findCheckout } from "@/lib/billing/sandbox";
import { formatPrice, PLANS } from "@/lib/plans";
import { requireWorkspace } from "@/lib/session";

export const metadata = { title: "Test checkout", robots: { index: false } };

export default async function Checkout({ params }: PageProps<"/checkout/[id]">) {
  const { workspace } = await requireWorkspace();
  const found = await findCheckout((await params).id);
  const back = <Link className="link" href="/app/billing">Back to billing</Link>;
  if (!found || found.checkout.workspaceId !== workspace.id || found.checkout.status === "paid") {
    return <Entry title="This checkout is closed" intro="It was paid or it expired. Start again from the billing page." below={back} />;
  }
  const { checkout } = found;
  const plan = PLANS[checkout.plan];
  const isUpgrade = checkout.amountCents !== plan.priceCents;
  return (
    <Entry title="Test checkout" intro="This is a practice payment page. It asks for no card details and no money moves." below={back}>
      <dl className="grid gap-2">
        <div className="flex justify-between gap-4"><dt>Dakbox {plan.name}, monthly</dt><dd className="num">{formatPrice(plan.priceCents)}</dd></div>
        {isUpgrade && <div className="flex justify-between gap-4 text-soft"><dt>Credit for the rest of your current plan</dt><dd className="num">−{formatPrice(plan.priceCents - checkout.amountCents)}</dd></div>}
        <div className="flex justify-between gap-4 border-t border-line pt-2 text-lg font-bold"><dt>Due today</dt><dd className="num">{formatPrice(checkout.amountCents)}</dd></div>
      </dl>
      <ActionForm action={payTestCheckout} className="mt-5 grid gap-3">
        <input type="hidden" name="id" value={checkout.id} />
        <Submit name="card" value="works">Pay with the test card</Submit>
        <Submit name="card" value="declined" className="btn btn-plain">Try a card that is declined</Submit>
      </ActionForm>
    </Entry>
  );
}
