"use client";

import { Entry } from "@/components/entry";

export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <Entry title="Something went wrong" intro="The page could not be loaded. Your data is safe.">
      <button className="btn btn-main w-full" onClick={reset}>Try again</button>
    </Entry>
  );
}
