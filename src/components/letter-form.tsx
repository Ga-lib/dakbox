"use client";

import { startTransition, useActionState } from "react";
import { startDemo } from "@/app/actions/auth";

/** The letterbox on the home page. The letter really arrives: it is the first message in the visitor's demo inbox. */
export function LetterForm() {
  const [state, run, pending] = useActionState(startDemo, null);
  return (
    <form
      action={run}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        startTransition(() => run(data));
      }}
      className="relative mx-auto w-full max-w-md"
    >
      <div className="relative z-10 rounded-t-[50%_38%] rounded-b-lg bg-post px-8 pt-16 pb-8">
        <div className="h-9 rounded-full bg-ink shadow-[inset_0_5px_0_#0b1424]" />
        <p className="mt-5 text-center text-lg font-semibold text-white">Post a letter</p>
      </div>
      <div className="overflow-hidden px-5 pb-1">
        <div className="letter -mt-1 rounded-b-md border border-t-0 border-line bg-white p-5" data-sent={pending}>
          <label htmlFor="letter" className="font-semibold">Your message</label>
          <textarea id="letter" name="message" rows={3} maxLength={500} required placeholder="Do you deliver to Chattogram?" className="field mt-1.5 resize-none" />
          <button className="btn btn-main mt-3 w-full" disabled={pending}>Send and see it arrive</button>
          <p className="mt-2.5 text-sm text-soft">Opens a private demo inbox. No sign-up. It is deleted after a day.</p>
        </div>
      </div>
      <p role="status" className={`mt-3 text-center ${state?.error ? "text-bad" : "text-soft"}`}>
        {pending ? "Opening your inbox…" : state?.error}
      </p>
    </form>
  );
}
