import Link from "next/link";
import { requestReset } from "@/app/actions/auth";
import { Entry } from "@/components/entry";
import { ActionForm, Field, Submit } from "@/components/forms";

export const metadata = { title: "Forgot password" };

export default function Forgot() {
  return (
    <Entry title="Reset your password" intro="We will email you a link that works for one hour." below={<Link className="link" href="/login">Back to sign in</Link>}>
      <ActionForm action={requestReset}>
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <Submit>Send the link</Submit>
      </ActionForm>
    </Entry>
  );
}
