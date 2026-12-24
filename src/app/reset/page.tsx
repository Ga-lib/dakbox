import Link from "next/link";
import { resetPassword } from "@/app/actions/auth";
import { Entry } from "@/components/entry";
import { ActionForm, Field, Submit } from "@/components/forms";

export const metadata = { title: "New password", referrer: "no-referrer" as const };

export default async function Reset({ searchParams }: PageProps<"/reset">) {
  const { token } = await searchParams;
  if (typeof token !== "string") {
    return <Entry title="This link has expired" intro="Reset links work once, for one hour." below={<Link className="link" href="/forgot">Get a new link</Link>} />;
  }
  return (
    <Entry title="Choose a new password">
      <ActionForm action={resetPassword}>
        <input type="hidden" name="token" value={token} />
        <Field label="New password" name="password" type="password" autoComplete="new-password" minLength={10} required hint="At least 10 characters." />
        <Submit>Save password</Submit>
      </ActionForm>
    </Entry>
  );
}
