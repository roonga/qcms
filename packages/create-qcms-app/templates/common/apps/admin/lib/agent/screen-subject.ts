"use client";

import { useEffect, useSyncExternalStore } from "react";

/* What the screen on show is about, where only the screen itself knows the name. The dock is a
   separate client tree, and the shell must not be handed every subject's id to name one. */
let subject: string | undefined;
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

function getSnapshot(): string | undefined {
  return subject;
}

function getServerSnapshot(): undefined {
  return undefined;
}

export function usePublishScreenSubject(next: string | undefined): void {
  useEffect(() => {
    subject = next;
    emit();
    return () => {
      subject = undefined;
      emit();
    };
  }, [next]);
}

export function useScreenSubject(): string | undefined {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
