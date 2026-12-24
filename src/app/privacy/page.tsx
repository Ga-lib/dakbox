import { SiteFooter, SiteHeader } from "@/components/shell";
import { getUser } from "@/lib/session";

export const metadata = { title: "Privacy" };

export default async function Privacy() {
  return (
    <>
      <SiteHeader signedIn={Boolean(await getUser())} />
      <main className="mx-auto max-w-2xl px-4 py-10 md:px-8 [&_h2]:mt-8 [&_h2]:text-xl [&_p]:mt-2">
        <h1 className="display text-4xl">Privacy</h1>
        <p>Dakbox is a portfolio project. Please do not use it for sensitive information.</p>
        <h2>If you have an account</h2>
        <p>We store your name, your email and a hash of your password. For each sign-in we also store the browser name and IP address, until the sign-in ends.</p>
        <h2>If you send a message through a form</h2>
        <p>We store what you typed, the time and the website it came from. The owner of that website can read it. Your IP address is used for a few minutes to stop floods and is not stored with the message.</p>
        <h2>If you turn on notifications</h2>
        <p>We store the address that your browser gives us for this device. Notifications are encrypted and travel through your browser maker&rsquo;s service, such as Google or Apple. Signing out deletes the address.</p>
        <h2>How long we keep it</h2>
        <p>Messages are deleted after 30 days on Free and after a year on Pro. On Business they stay until the owner deletes them. Demo inboxes are deleted after about a day.</p>
        <h2>Cookies</h2>
        <p>One cookie keeps you signed in and one remembers your workspace. There is no tracking and no advertising.</p>
        <h2>Delete everything</h2>
        <p>The Account page has a button that deletes your account, your workspaces and all their messages at once.</p>
      </main>
      <SiteFooter />
    </>
  );
}
