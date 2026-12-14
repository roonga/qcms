"use client";

import { usePublishScreenSubject } from "@/lib/agent/screen-subject";

/** Names the subject of the screen on show to the dock, which would otherwise have only its id. */
export function ScreenSubject({ name }: { readonly name: string }) {
  usePublishScreenSubject(name);
  return null;
}
