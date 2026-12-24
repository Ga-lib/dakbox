"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";

/** Posts to the form's real public address, the same way a customer's website does. */
export function TestMessage({ endpoint }: { endpoint: string }) {
  const router = useRouter();
  const [state, setState] = useState<{ busy?: boolean; ok?: string; error?: string }>({});
  return (
    <form
      className="grid gap-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const form = event.currentTarget;
        setState({ busy: true });
        try {
          const response = await fetch(endpoint, {
            method: "POST", headers: { "content-type": "application/json" },
            body: JSON.stringify(Object.fromEntries(new FormData(form))),
          });
          const answer = await response.json();
          setState(response.ok ? { ok: "Sent. It is in the inbox now." } : { error: answer.error.message });
          router.refresh();
        } catch {
          setState({ error: "The message could not be sent. Check your connection." });
        }
      }}
    >
      <label htmlFor="test-name" className="font-semibold">Name
        <input id="test-name" name="name" className="field mt-1 font-normal" defaultValue="Test visitor" required />
      </label>
      <label htmlFor="test-text" className="font-semibold">Message
        <textarea id="test-text" name="message" rows={2} className="field mt-1 font-normal" defaultValue="Hello from the test form." required />
      </label>
      <button className="btn btn-plain justify-self-start" disabled={state.busy}>Send test message</button>
      <p role="status" className={state.error ? "text-bad" : "text-good"}>{state.error ?? state.ok}</p>
    </form>
  );
}
