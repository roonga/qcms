"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, type RefObject } from "react";

import { Button, Dialog } from "@/components/kit";
import { t } from "@/lib/i18n/en";
import { leavingHref } from "@/lib/unsaved-guard";

/**
 * Warns before edits that are not stored are lost. `unload` asks the browser to confirm a tab
 * close, reload or full-page navigation; `leave` asks in a dialog before a link takes the user
 * off the screen. The App Router offers no way to block its own Back, so in-app Back is not
 * guarded.
 */
export function UnsavedGuard({
  unload,
  leave,
  subject,
  watch = [],
}: {
  readonly unload: boolean;
  readonly leave: boolean;
  readonly subject: "question" | "draft" | "appearance";
  /** Query parameters the screen remounts its editor on. */
  readonly watch?: readonly string[];
}) {
  const [pending, setPending] = useState<string | null>(null);
  const origin = useRef<HTMLElement | null>(null);
  const stayRef = useRef<HTMLSpanElement>(null);
  const watched = watch.join("&");

  useEffect(() => {
    if (!unload) return undefined;
    function onBeforeUnload(event: BeforeUnloadEvent): void {
      event.preventDefault();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
    };
  }, [unload]);

  useEffect(() => {
    if (!leave) return undefined;
    const names = watched === "" ? [] : watched.split("&");
    function onClick(event: MouseEvent): void {
      if (!(event.target instanceof Element)) return;
      const anchor = event.target.closest("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      const href = leavingHref(
        event,
        {
          href: anchor.href,
          target: anchor.target,
          download: anchor.hasAttribute("download"),
          exempt: false,
        },
        `${window.location.pathname}${window.location.search}`,
        names,
        window.location.origin,
        anchor.getAttribute("aria-current") === "page",
      );
      if (href === undefined) return;
      event.preventDefault();
      event.stopPropagation();
      origin.current = anchor;
      setPending(href);
    }
    document.addEventListener("click", onClick, true);
    return () => {
      document.removeEventListener("click", onClick, true);
    };
  }, [leave, watched]);

  useEffect(() => {
    if (pending === null) return;
    stayRef.current?.querySelector<HTMLElement>("button")?.focus();
  }, [pending]);

  function stay(): void {
    setPending(null);
    const anchor = origin.current;
    origin.current = null;
    if (anchor === null) return;
    window.setTimeout(() => {
      if (anchor.isConnected) anchor.focus();
    }, 0);
  }

  if (pending === null) return null;

  return (
    <LeaveDialog
      href={pending}
      subject={subject}
      stayRef={stayRef}
      onStay={stay}
      onLeave={() => {
        origin.current = null;
        setPending(null);
      }}
    />
  );
}

/** Mounted only once a link is stopped, so screens rendered outside the App Router never need one. */
function LeaveDialog({
  href,
  subject,
  stayRef,
  onStay,
  onLeave,
}: {
  readonly href: string;
  readonly subject: "question" | "draft" | "appearance";
  readonly stayRef: RefObject<HTMLSpanElement | null>;
  readonly onStay: () => void;
  readonly onLeave: () => void;
}) {
  const router = useRouter();
  return (
    <Dialog
      isOpen
      role="alertdialog"
      title={t("unsaved.title")}
      onOpenChange={(isOpen) => {
        if (!isOpen) onStay();
      }}
    >
      <div className="flex flex-col gap-4" data-testid="qcms-unsaved-guard">
        <p className="text-sm text-(--color-text)">{t(`unsaved.body.${subject}`)}</p>
        <div className="flex flex-wrap gap-2">
          <span ref={stayRef}>
            <Button variant="primary" size="md" onPress={onStay}>
              {t("unsaved.stay")}
            </Button>
          </span>
          <Button
            variant="secondary"
            size="md"
            onPress={() => {
              onLeave();
              router.push(href);
            }}
          >
            {t("unsaved.leave")}
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
