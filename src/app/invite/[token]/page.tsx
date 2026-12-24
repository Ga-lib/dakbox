import Link from "next/link";
import { acceptInvite } from "@/app/actions/workspace";
import { Entry } from "@/components/entry";
import { ActionForm, Submit } from "@/components/forms";
import { getUser } from "@/lib/session";
import { findInvite } from "@/lib/workspaces";

export const metadata = { title: "Invitation", robots: { index: false }, referrer: "no-referrer" as const };

export default async function Invite({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const [found, user] = await Promise.all([findInvite(token), getUser()]);
  if (!found) return <Entry title="This invite no longer works" intro="Invites last 7 days and work once. Ask for a new link." />;
  const next = encodeURIComponent(`/invite/${token}`);
  return (
    <Entry title={`Join ${found.workspaceName}`} intro={`${found.invitedBy} invited you to read and answer form messages together.`}>
      {user ? (
        <ActionForm action={acceptInvite}>
          <input type="hidden" name="token" value={token} />
          <p>You are signed in as <strong>{user.name}</strong>.</p>
          <Submit>Join the workspace</Submit>
        </ActionForm>
      ) : (
        <div className="grid gap-3">
          <Link className="btn btn-main" href={`/signup?next=${next}`}>Create an account and join</Link>
          <Link className="btn btn-plain" href={`/login?next=${next}`}>I have an account</Link>
        </div>
      )}
    </Entry>
  );
}
