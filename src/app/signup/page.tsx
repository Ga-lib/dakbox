import Link from "next/link";
import { redirect } from "next/navigation";
import { signUp } from "@/app/actions/auth";
import { Entry } from "@/components/entry";
import { ActionForm, Field, Submit } from "@/components/forms";
import { emailEnabled } from "@/lib/email";
import { safePath } from "@/lib/paths";
import { getUser } from "@/lib/session";

export const metadata = { title: "Create an account" };

export default async function SignUp({ searchParams }: PageProps<"/signup">) {
  const next = safePath((await searchParams).next);
  if (await getUser()) redirect(next);
  return (
    <Entry
      title="Create a free account"
      intro="50 messages a month. No card needed."
      below={<p>Already have an account? <Link className="link" href={`/login?next=${encodeURIComponent(next)}`}>Sign in</Link></p>}
    >
      <ActionForm action={signUp}>
        <input type="hidden" name="next" value={next} />
        <Field label="Your name" name="name" autoComplete="name" maxLength={80} required />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field
          label="Password" name="password" type="password" autoComplete="new-password" minLength={10} maxLength={128} required
          hint={emailEnabled ? "At least 10 characters." : "At least 10 characters. Save it in a password manager: this site cannot email you a reset link."}
        />
        <Submit>Create account</Submit>
      </ActionForm>
    </Entry>
  );
}
