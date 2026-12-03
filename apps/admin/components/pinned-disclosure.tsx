"use client";

import { useEffect, useState, type ReactNode } from "react";

/** A disclosure held open, with an inert summary, at and above `query`. */
export function PinnedDisclosure({
  query,
  className,
  children,
}: {
  readonly query: string;
  readonly className: string;
  readonly children: ReactNode;
}) {
  const [open, setOpen] = useState(true);
  const [ready, setReady] = useState(false);
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    const media = window.matchMedia(query);
    const sync = (): void => {
      setPinned(media.matches);
      // Recompute the default only when crossing the responsive boundary; ordinary rerenders must preserve the
      // reader's toggle.
      setOpen(media.matches);
      setReady(true);
    };
    sync();
    media.addEventListener("change", sync);
    return () => {
      media.removeEventListener("change", sync);
    };
  }, [query]);

  return (
    <details
      className={className}
      open={open}
      // Preserve the reader's choice across rerenders; recomputing it on every render would shut the disclosure.
      onToggle={(event) => {
        setOpen(event.currentTarget.open);
      }}
      // Preventing the summary click also covers Enter and Space, whose native action dispatches click. Only this
      // disclosure's own summary: nested accordions must still toggle.
      onClickCapture={(event) => {
        if (!pinned) return;
        const summary = (event.target as HTMLElement).closest("summary");
        if (summary?.parentElement === event.currentTarget) event.preventDefault();
      }}
      {...(ready ? { "data-ready": "" } : {})}
    >
      {children}
    </details>
  );
}
