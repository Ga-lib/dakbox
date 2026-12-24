import Link from "next/link";
import { redirect } from "next/navigation";
import { signIn } from "@/app/actions/auth";
import { Entry } from "@/components/entry";
import { ActionForm, Field, Submit } from "@/components/forms";
import { DemoButton } from "@/components/shell";
import { emailEnabled } from "@/lib/email";
import { safePath } from "@/lib/paths";
import { getUser } from "@/lib/session";

export const metadata = { title: "Sign in" };

export default async function Login({ searchParams }: PageProps<"/login">) {
  const query = await searchParams;
  const next = safePath(query.next);
  if (await getUser()) redirect(next);
  return (
    <Entry
      title="Sign in"
      intro={query.reset ? "Your new password is saved. Sign in with it." : undefined}
      below={
        <div className="grid justify-items-start gap-4">
          <p>New here? <Link className="link" href={`/signup?next=${encodeURIComponent(next)}`}>Create a free account</Link></p>
          <DemoButton>Look around in the demo</DemoButton>
        </div>
      }
    >
      <ActionForm action={signIn}>
        <input type="hidden" name="next" value={next} />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Field label="Password" name="password" type="password" autoComplete="current-password" required />
        <Submit>Sign in</Submit>
        {emailEnabled && <Link className="link justify-self-center" href="/forgot">Forgot your password?</Link>}
      </ActionForm>
    </Entry>
  );
}
