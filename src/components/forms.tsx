"use client";

import { startTransition, useActionState, useState, type ComponentProps, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { ActionResult } from "@/app/actions/result";

export function Submit({ children, className = "btn btn-main", ...props }: ComponentProps<"button">) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" {...props} className={className} disabled={pending || props.disabled} aria-busy={pending}>
      {children}
    </button>
  );
}

export function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button" className="btn btn-plain btn-small shrink-0"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch { /* The text next to the button can still be selected by hand. */ }
      }}
    >
      <span aria-live="polite">{copied ? "Copied" : label}</span>
    </button>
  );
}

type Props = {
  action: (state: ActionResult, data: FormData) => Promise<ActionResult>;
  children: ReactNode;
  className?: string;
};

/** A form that shows what its server action answered. Typed text stays in place after an error. */
export function ActionForm({ action, children, className = "grid gap-4" }: Props) {
  const [state, run, pending] = useActionState(action, null);
  return (
    <form
      aria-busy={pending}
      className={className}
      action={run}
      onSubmit={(event) => {
        // React clears a form after its action. Calling the action by hand keeps the text.
        event.preventDefault();
        const form = event.currentTarget;
        const data = new FormData(form, (event.nativeEvent as SubmitEvent).submitter);
        startTransition(() => run(data));
      }}
    >
      {state?.error && <p role="alert" className="rounded-md bg-[#f7dfe4] px-3 py-2 text-bad">{state.error}</p>}
      {state?.ok && <p role="status" className="rounded-md bg-[#dcefe4] px-3 py-2 text-good">{state.ok}</p>}
      {state?.secret && (
        <div className="flex items-center gap-2 rounded-md border border-line bg-white p-2">
          <code className="code min-w-0 flex-1 overflow-x-auto px-1 whitespace-nowrap" tabIndex={0}>{state.secret}</code>
          <CopyButton text={state.secret} />
        </div>
      )}
      <fieldset disabled={pending} className="contents">{children}</fieldset>
    </form>
  );
}

export function Field({ label, hint, ...props }: ComponentProps<"input"> & { label: string; hint?: ReactNode }) {
  const id = props.id ?? `field-${props.name}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-semibold">{label}</label>
      <input id={id} className="field" aria-describedby={hint ? `${id}-hint` : undefined} {...props} />
      {hint && <p id={`${id}-hint`} className="mt-1 text-sm text-soft">{hint}</p>}
    </div>
  );
}
