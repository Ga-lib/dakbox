import { changePassword, deleteAccount, updateName } from "@/app/actions/auth";
import { ActionForm, Field, Submit } from "@/components/forms";
import { PushCard } from "@/components/push-card";
import { PageHead } from "@/components/ui";
import { pushPublicKey } from "@/lib/push";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Account" };

export default async function Account() {
  const user = await requireUser();
  const isDemo = user.role === "demo";
  return (
    <>
      <PageHead title="Account">{isDemo ? "You are using a demo account." : user.email}</PageHead>
      <div className="grid max-w-xl gap-5">
        <PushCard publicKey={pushPublicKey()} />
        <section className="card p-5"><h2 className="mb-4 text-lg">Your name</h2>
          <ActionForm action={updateName}>
            <Field label="Name" name="name" defaultValue={user.name} maxLength={80} autoComplete="name" required />
            <Submit className="btn btn-plain justify-self-start">Save name</Submit>
          </ActionForm>
        </section>
        {!isDemo && (
          <section className="card p-5"><h2 className="mb-4 text-lg">Password</h2>
            <ActionForm action={changePassword}>
              <Field label="Current password" name="current" type="password" autoComplete="current-password" required />
              <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={10} required hint="At least 10 characters. Other devices are signed out." />
              <Submit className="btn btn-plain justify-self-start">Change password</Submit>
            </ActionForm>
          </section>
        )}
        <section className="card p-5"><h2 className="text-lg">Delete account</h2>
          <p className="mt-1 mb-4 text-soft">Your workspaces, forms and messages are deleted at once, and paid plans stop. This cannot be undone.</p>
          <ActionForm action={deleteAccount}>
            <Field label="Type delete to confirm" name="confirm" autoComplete="off" autoCapitalize="none" required />
            <Submit className="btn btn-bad justify-self-start">Delete my account</Submit>
          </ActionForm>
        </section>
      </div>
    </>
  );
}
