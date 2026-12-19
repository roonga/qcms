"use client";

import { useEffect, useSyncExternalStore } from "react";

import type { DraftForm, PinnableQuestion } from "../forms/types";
import type { ReadState } from "../read-state";
import type { AgentAccept } from "../server/forms";

/** The shell panel and builder are separate client trees; share a snapshot and accept callback while the builder retains draft ownership. */
export interface BuilderAssistSnapshot {
  readonly endpoint: string;
  /** Read-only callers use screen assist because form assist requires write access and has no acceptable draft for them. */
  readonly canPropose: boolean;
  readonly draft: DraftForm;
  readonly draftUpdatedAt: string | undefined;
  /** The question library the builder read, so a card names questions as the builder does. */
  readonly library?: ReadState<readonly PinnableQuestion[]>;
  /* Settles once the accept's own save has succeeded or failed, so a plan's next step never runs ahead of it. */
  readonly accept: (proposedDraft: DraftForm, accept: AgentAccept) => Promise<AcceptOutcome>;
}

export type AcceptOutcome =
  { readonly saved: true } | { readonly saved: false; readonly message: string };

let snapshot: BuilderAssistSnapshot | undefined;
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

function getSnapshot(): BuilderAssistSnapshot | undefined {
  return snapshot;
}

function getServerSnapshot(): undefined {
  return undefined;
}

export function usePublishBuilderAssist(next: BuilderAssistSnapshot | undefined): void {
  useEffect(() => {
    snapshot = next;
    emit();
    return () => {
      snapshot = undefined;
      emit();
    };
  }, [next]);
}

let waiting: ((draftUpdatedAt: string | undefined) => void)[] = [];

export function recordDraftSaved(draftUpdatedAt: string | undefined): void {
  const waiters = waiting;
  waiting = [];
  for (const resolve of waiters) resolve(draftUpdatedAt);
}

/** Wait for the next successful save before proposing publication: accepted question pins must exist first. Use the save token, not a possibly stale render. */
export function nextDraftSaved(timeoutMs = 20_000): Promise<string | undefined> {
  return new Promise((resolve) => {
    const held: { timer?: ReturnType<typeof setTimeout> } = {};
    const settle = (draftUpdatedAt: string | undefined): void => {
      if (held.timer !== undefined) clearTimeout(held.timer);
      resolve(draftUpdatedAt);
    };
    held.timer = setTimeout(() => {
      waiting = waiting.filter((candidate) => candidate !== settle);
      resolve(undefined);
    }, timeoutMs);
    waiting = [...waiting, settle];
  });
}

export function useBuilderAssist(): BuilderAssistSnapshot | undefined {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

export function builderAssistSnapshot(): BuilderAssistSnapshot | undefined {
  return snapshot;
}
