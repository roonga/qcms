/**
 * A value read through `useSyncExternalStore` rather than carried in a context value: a context
 * change above a streamed Suspense boundary that has not hydrated renders that boundary a second
 * time beside its server copy (issue #1531), and a store update re-renders only its readers.
 */
export interface ValueStore<T> {
  readonly get: () => T;
  readonly subscribe: (listener: () => void) => () => void;
}

export interface WritableValueStore<T> extends ValueStore<T> {
  readonly set: (next: T) => void;
}

export function valueStore<T>(initial: T): WritableValueStore<T> {
  let value = initial;
  const listeners = new Set<() => void>();
  return {
    get: () => value,
    set: (next) => {
      if (Object.is(next, value)) return;
      value = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}
