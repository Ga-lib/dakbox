import { claimAdmin } from "@/app/actions/auth";
import { Entry } from "@/components/entry";
import { ActionForm, Field, Submit } from "@/components/forms";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Admin setup", robots: { index: false } };

export default async function SetupAdmin() {
  const user = await requireUser();
  return (
    <Entry title="Become the admin" intro={`This makes ${user.email} the admin of this service. It works once.`}>
      <ActionForm action={claimAdmin}>
        <Field label="Setup code" name="code" type="password" autoComplete="off" required hint="The value of ADMIN_SETUP_CODE in the server's settings." />
        <Submit>Make me the admin</Submit>
      </ActionForm>
    </Entry>
  );
}
