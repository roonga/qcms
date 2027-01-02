"use client";

import type { ReactNode } from "react";

import { useUntilHydrated } from "@/lib/hydrated";

/** The name at the head of a table row, which opens that row's sheet and reads as a link does. */
export function RowOpener({
  onPress,
  children,
}: {
  readonly onPress: () => void;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      className="qcms-text-link qcms-rowopen"
      onClick={onPress}
      {...useUntilHydrated()}
    >
      {children}
    </button>
  );
}
