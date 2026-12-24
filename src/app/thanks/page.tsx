import { Entry } from "@/components/entry";

export const metadata = { title: "Message", robots: { index: false } };

const PROBLEMS: Record<string, string> = {
  form_not_found: "This form's address is wrong. Tell the owner of the website.",
  form_closed: "This form does not accept messages right now.",
  origin_not_allowed: "This form does not accept messages from the website you came from.",
  quota_exceeded: "This form has reached its limit for the month. Try to reach the website's owner another way.",
  slow_down: "Too many messages at once. Go back and try again in a minute.",
  empty: "The message was empty. Go back and fill in the form.",
  files_not_supported: "This form cannot take files. Go back and send it without one.",
  too_large: "The message is too long. Go back and shorten it.",
};

export default async function Thanks({ searchParams }: PageProps<"/thanks">) {
  const { problem } = await searchParams;
  if (typeof problem === "string") {
    return <Entry title="Your message was not sent" intro={PROBLEMS[problem] ?? "Something went wrong. Go back and try again."} />;
  }
  return <Entry title="Thank you, your message is sent" intro="You can close this page or go back to the website." />;
}
