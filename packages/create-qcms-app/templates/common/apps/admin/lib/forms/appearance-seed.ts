"use client";

import { useCallback, useState } from "react";

import type { Appearance } from "@roonga/qcms-core";

import { sameAppearance } from "./appearance-edit.ts";

export interface SeededAppearance {
  /** What the preview renders: the stored look, or the one the drawer is holding over it. */
  readonly appearance: Appearance | null;
  /** The drawer's live edit, which the stored look no longer replaces. */
  readonly preview: (next: Appearance | null) => void;
  /** Called once a save has stored what the drawer was holding. */
  readonly settle: () => void;
  /** Drops what the drawer was holding, so the stored look shows again. */
  readonly revert: () => void;
  /** Whether the drawer holds a look the draft has not got. */
  readonly dirty: boolean;
}

/**
 * The preview follows the stored draft, so a turn's own appearance edit and its Undo reach the
 * open page with no reload. While the drawer is holding a look the draft has not got, a
 * derive's among them, the stored value is held back rather than overwriting it.
 */
export function useSeededAppearance(stored: Appearance | null): SeededAppearance {
  const [appearance, setAppearance] = useState<Appearance | null>(stored);
  const [seeded, setSeeded] = useState<Appearance | null>(stored);
  const [held, setHeld] = useState(false);

  if (seeded !== stored) {
    setSeeded(stored);
    if (!held) setAppearance(stored);
  }

  const preview = useCallback((next: Appearance | null) => {
    setHeld(true);
    setAppearance(next);
  }, []);

  const settle = useCallback(() => {
    setHeld(false);
  }, []);

  const revert = useCallback(() => {
    setHeld(false);
    setAppearance(seeded);
  }, [seeded]);

  return {
    appearance,
    preview,
    settle,
    revert,
    dirty: held && !sameAppearance(appearance, stored),
  };
}
