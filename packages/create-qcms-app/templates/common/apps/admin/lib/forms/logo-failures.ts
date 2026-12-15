/**
 * The logo addresses that failed on this page, kept above the preview so a layout switch that
 * remounts it does not ask again. A save or a kept theme can bind a key that failed, so either
 * forgets them all and moves the revision on, and the next render asks once more.
 */
const failed = new Set<string>();
const listeners = new Set<() => void>();
let revision = 0;

export function subscribeLogoFailures(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Moves on each time the failures are forgotten. */
export function logoFailureRevision(): number {
  return revision;
}

export function hasLogoFailed(src: string): boolean {
  return failed.has(src);
}

export function markLogoFailed(src: string): void {
  failed.add(src);
}

/** Called once a save or a kept theme may have bound a key that failed. */
export function forgetLogoFailures(): void {
  if (failed.size === 0) return;
  failed.clear();
  revision += 1;
  for (const listener of listeners) listener();
}
