"use client";

import { useSyncExternalStore } from "react";

import type { ProposedFormOutline } from "./proposed-form";

/**
 * The form the builder's pending create card proposes, shared by the assistant pane, which holds
 * the card, and the preview pane beside it. Held in memory only: it is the card's own content, and
 * the card does not outlive the page either.
 */

let outline: ProposedFormOutline | undefined;
let listeners: readonly (() => void)[] = [];

function subscribe(listener: () => void): () => void {
  listeners = [...listeners, listener];
  return () => {
    listeners = listeners.filter((candidate) => candidate !== listener);
  };
}

function snapshot(): ProposedFormOutline | undefined {
  return outline;
}

function serverSnapshot(): ProposedFormOutline | undefined {
  return undefined;
}

export function publishProposedForm(next: ProposedFormOutline | undefined): void {
  if (outline === next) return;
  outline = next;
  for (const listener of listeners) listener();
}

export function useProposedForm(): ProposedFormOutline | undefined {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}
