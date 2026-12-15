"use client";

import { ScreenError } from "@/components/shell/screen-error";

/** A screen that threw while it rendered, kept inside the shell the person was already in. */
export default function ShellScreenError({ retry }: { readonly retry: () => void }) {
  return <ScreenError onRetry={retry} />;
}
