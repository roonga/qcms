"use client";

import { useSyncExternalStore } from "react";

const subscribeToNothing = () => () => {};
const hydrated = () => true;
const notYetHydrated = () => false;

/** Disable Server Action submits until hydration: no-referrer navigation POSTs carry Origin: null and Next refuses them, losing unsaved state. External-store snapshots make SSR and the hydrating render agree. */
export function useIsHydrated(): boolean {
  return useSyncExternalStore(subscribeToNothing, hydrated, notYetHydrated);
}

const PRE_HYDRATION = { "aria-disabled": true } as const;
const HYDRATED = {} as const;

/** Spread on a raw React-only `<button>`: `aria-disabled` until this component hydrates (issue #1091). */
export function useUntilHydrated(): { readonly "aria-disabled"?: true } {
  return useIsHydrated() ? HYDRATED : PRE_HYDRATION;
}
