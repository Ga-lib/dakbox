"use client";

import NextLink, { useLinkStatus } from "next/link";
import type { ComponentProps } from "react";

function Progress() {
  const { pending } = useLinkStatus();
  return pending ? <span className="loading-bar" role="status"><span className="sr-only">Loading</span></span> : null;
}

/** A link that shows a bar at the top while the next page loads, so a tap never looks ignored. */
export default function Link({ children, ...props }: ComponentProps<typeof NextLink>) {
  return <NextLink {...props}>{children}<Progress /></NextLink>;
}
