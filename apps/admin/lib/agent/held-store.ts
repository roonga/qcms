"use client";

import { useEffect, useSyncExternalStore } from "react";

import { parseStoredHeld, serializeHeld, type HeldState } from "./held-proposal";

/**
 * The builder's held proposal, shared by the assistant pane and the preview. It lives in this
 * tab's session storage beside the builder conversation, so a reload keeps it, another tab
 * never sees it and sign-out drops it.
 */

interface Binding {
  readonly key: string;
  readonly user: string;
}

let binding: Binding | undefined;
let held: HeldState | undefined;
let listeners: readonly (() => void)[] = [];

function emit(): void {
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners = [...listeners, listener];
  return () => {
    listeners = listeners.filter((candidate) => candidate !== listener);
  };
}

function snapshot(): HeldState | undefined {
  return held;
}

function serverSnapshot(): HeldState | undefined {
  return undefined;
}

function persist(): void {
  if (binding === undefined) return;
  try {
    if (held === undefined) window.sessionStorage.removeItem(binding.key);
    else window.sessionStorage.setItem(binding.key, serializeHeld(held, binding.user));
  } catch {
    return;
  }
}

/** Read once per entry and user, after hydration, since the server has no tab storage. */
function bind(key: string, user: string): void {
  if (binding?.key === key && binding.user === user) return;
  binding = { key, user };
  try {
    held = parseStoredHeld(window.sessionStorage.getItem(key), user);
  } catch {
    held = undefined;
  }
  emit();
}

export function publishHeld(next: HeldState | undefined): void {
  held = next;
  persist();
  emit();
}

export function currentHeld(): HeldState | undefined {
  return held;
}

/** The held proposal for this builder's storage entry, bound to the signed-in user. */
export function useHeld(key: string, user: string): HeldState | undefined {
  useEffect(() => {
    bind(key, user);
  }, [key, user]);
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}

/** The preview's read: whatever the assistant pane bound, without binding anything itself. */
export function useHeldSnapshot(): HeldState | undefined {
  return useSyncExternalStore(subscribe, snapshot, serverSnapshot);
}
