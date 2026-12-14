"use client";

import { ScreenError } from "@/components/shell/screen-error";

/** A screen that threw while it rendered, kept inside the shell the person was already in. */
export default function ShellScreenError({ reset }: { readonly reset: () => void }) {
  return <ScreenError onRetry={reset} />;
}
