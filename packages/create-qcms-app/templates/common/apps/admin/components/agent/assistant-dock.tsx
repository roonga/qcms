"use client";

import { usePathname, useSearchParams } from "next/navigation";
import {
  useCallback,
  startTransition,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type CSSProperties,
} from "react";

import { AssistIconButton } from "@/components/forms/assist-icon-button";
import { AssistMark } from "@/components/forms/assist-mark";
import { AssistantButton } from "@/components/agent/assistant-button";
import { AssistantConversation } from "@/components/agent/assistant-conversation";
import { PaneWidthMenu } from "@/components/agent/pane-width-menu";
import { ResizeEdge } from "@/components/agent/resize-edge";
import { useSidebar } from "@/components/sidebar-toggle";
import { useBuilderAssist } from "@/lib/agent/builder-assist-bridge";
import { contextChipLabel } from "@/lib/agent/context-chip";
import { ConversationProvider, useConversation } from "@/lib/agent/conversation";
import { screenWithFilters } from "@/lib/agent/screen-filters";
import { useScreenSubject } from "@/lib/agent/screen-subject";
import {
  ASSISTANT_BUTTON_ID,
  PANEL_CONTENT_MIN_WIDTH,
  PANEL_DEFAULT_WIDTH,
  PANEL_ID,
  PANEL_MAX_WIDTH,
  PANEL_RAIL_HELD_QUERY,
  clampPanelWidth,
  panelCookie,
  panelWidthLimit,
  type PanelState,
} from "@/lib/agent/panel";
import {
  AssistantContext,
  useAssistant,
  type AssistantControl,
  type AssistantMode,
} from "@/lib/agent/panel-context";
import { screenForPath } from "@/lib/agent/screens";
import { isBuilderPath } from "@/lib/shell/modes";
import { ProposalSeamProvider } from "@/lib/agent/waiting";
import { t } from "@/lib/i18n/en";

function modeFor(sheet: boolean, expanded: boolean): AssistantMode {
  if (sheet) return "sheet";
  return expanded ? "expanded" : "dock";
}

const TAB_STOPS = [
  "a[href]",
  "button:not([disabled])",
  "input:not([disabled])",
  "textarea:not([disabled])",
  "select:not([disabled])",
  '[tabindex]:not([tabindex="-1"])',
].join(",");

function wrapTab(event: ReactKeyboardEvent<HTMLDivElement>): void {
  const panel = document.getElementById(PANEL_ID);
  if (panel === null) return;
  const stops = [...panel.querySelectorAll<HTMLElement>(TAB_STOPS)].filter(
    (element) => element.getClientRects().length > 0,
  );
  const first = stops.at(0);
  const last = stops.at(-1);
  if (first === undefined || last === undefined) return;
  const edge = event.shiftKey ? first : last;
  if (document.activeElement !== edge) return;
  event.preventDefault();
  (event.shiftKey ? last : first).focus();
}

/** The widest the dock may be beside the rail and the content column's minimum, once the shell is laid out. */
function dockLimit(held: boolean): number | undefined {
  const body = document.querySelector<HTMLElement>(".qcms-shell-body");
  if (body === null) return undefined;
  const rail = document.querySelector<HTMLElement>(".qcms-rail");
  const reserve = (rail?.getBoundingClientRect().width ?? 0) + PANEL_CONTENT_MIN_WIDTH;
  return panelWidthLimit(body.clientWidth, reserve, held ? PANEL_DEFAULT_WIDTH : PANEL_MAX_WIDTH);
}

function sheetWidth(): boolean {
  return window.matchMedia("(max-width: 1023.9px)").matches;
}

export function AssistantProvider({
  initial,
  secureCookies,
  userId,
  environment,
  children,
}: {
  readonly initial: PanelState;
  readonly secureCookies: boolean;
  /** Who a stored conversation must belong to before this tab restores it. */
  readonly userId: string;
  /** The environment this render was served for, `""` when it could not be read. */
  readonly environment: string;
  readonly children: ReactNode;
}) {
  const pathname = usePathname();
  const search = useSearchParams();
  const [open, setOpen] = useState(initial.open);
  const [width, setWidth] = useState(initial.width);
  const [limit, setLimit] = useState(PANEL_MAX_WIDTH);
  const [held, setHeld] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [working, setWorking] = useState(false);
  const [announcement, setAnnouncement] = useState("");
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const sidebar = useSidebar();
  const hold = sidebar.hold;
  // The builder has no rail to hold and gives its own pane a width, so the dock measures nothing there.
  const inBuilder = isBuilderPath(pathname);

  /* Read only while open: a context change before a streamed Suspense boundary hydrates makes
     React render that boundary again on the client, beside its still-hidden server copy. Each
     first read on mount is a transition, which React may hold until such a boundary has
     hydrated, rather than an urgent update that renders it again (issue #1531). */
  useEffect(() => {
    if (!open) return undefined;
    const read = (): void => {
      setSheet(sheetWidth());
    };
    startTransition(read);
    window.addEventListener("resize", read);
    return () => {
      window.removeEventListener("resize", read);
    };
  }, [open]);

  useEffect(() => {
    const apply = (): void => {
      const inRange = window.matchMedia(PANEL_RAIL_HELD_QUERY).matches;
      setHeld(inRange);
      hold(open && inRange && !inBuilder);
    };
    startTransition(apply);
    window.addEventListener("resize", apply);
    return () => {
      window.removeEventListener("resize", apply);
      hold(false);
    };
  }, [open, hold, inBuilder]);

  // The content column keeps its minimum and the dock gives way, so no width can scroll the page sideways.
  useEffect(() => {
    const body = document.querySelector<HTMLElement>(".qcms-shell-body");
    if (inBuilder) {
      setLimit(PANEL_MAX_WIDTH);
      return undefined;
    }
    if (!open || body === null) return undefined;
    const measure = (): void => {
      const next = dockLimit(held);
      if (next !== undefined) setLimit(next);
    };
    startTransition(measure);
    const watch = new ResizeObserver(() => {
      startTransition(measure);
    });
    watch.observe(body);
    const rail = document.querySelector<HTMLElement>(".qcms-rail");
    if (rail !== null) watch.observe(rail);
    return () => {
      watch.disconnect();
    };
  }, [held, inBuilder, open, pathname]);

  // Focus in the opening commit; a later task could overwrite the operator's intervening focus move.
  const grabbed = useRef(initial.open);
  useEffect(() => {
    if (!open) {
      grabbed.current = false;
      return;
    }
    if (grabbed.current) return;
    grabbed.current = true;
    composerRef.current?.focus();
  }, [open]);

  const remember = useCallback(
    (next: PanelState) => {
      document.cookie = panelCookie(next, secureCookies);
    },
    [secureCookies],
  );

  // Keep the remembered width as the operator chose it; a window too narrow for it only shows less.
  const shown = clampPanelWidth(width, limit);
  const control = useMemo<AssistantControl>(
    () => ({
      open,
      mode: modeFor(sheet, expanded),
      width: shown,
      limit,
      working,
      announcement,
      screen: screenWithFilters(screenForPath(pathname), search ?? undefined),
      environment,
      userId,
      composerRef,
      show: () => {
        setSheet(sheetWidth());
        const next = inBuilder ? undefined : dockLimit(held);
        if (next !== undefined) setLimit(next);
        setOpen(true);
        remember({ open: true, width });
      },
      close: () => {
        setOpen(false);
        setExpanded(false);
        remember({ open: false, width });
        // Wait for the paint that removes inert before restoring focus; focusing an inert subtree does nothing.
        window.setTimeout(() => document.getElementById(ASSISTANT_BUTTON_ID)?.focus(), 0);
      },
      toggleExpanded: () => {
        setExpanded((was) => !was);
      },
      resize: (next) => {
        const clamped = clampPanelWidth(next, limit);
        setWidth(clamped);
        remember({ open, width: clamped });
      },
      setWorking,
      announce: setAnnouncement,
    }),
    [
      announcement,
      environment,
      expanded,
      held,
      inBuilder,
      limit,
      open,
      pathname,
      remember,
      search,
      sheet,
      shown,
      userId,
      width,
      working,
    ],
  );

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (inBuilder) return;
      if (!event.altKey || !event.shiftKey || event.key.toLowerCase() !== "a") return;
      const active = document.activeElement;
      const typing =
        active instanceof HTMLInputElement ||
        active instanceof HTMLTextAreaElement ||
        (active instanceof HTMLElement && active.isContentEditable);
      const inPanel = document.getElementById(PANEL_ID)?.contains(active) === true;
      if (typing && !inPanel) return;
      event.preventDefault();
      if (open) composerRef.current?.focus();
      else control.show();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [control, open, inBuilder]);

  return (
    <AssistantContext.Provider value={control}>
      <ProposalSeamProvider onReview={control.show}>{children}</ProposalSeamProvider>
    </AssistantContext.Provider>
  );
}

/** The dock is not part of the builder, which carries its own assistant pane. */
export function AssistantButtonSlot() {
  const control = useAssistant();
  const pathname = usePathname();
  if (control === undefined || isBuilderPath(pathname)) return null;
  return (
    <AssistantButton
      open={control.open}
      working={control.working}
      onPress={control.open ? control.close : control.show}
    />
  );
}

/* The conversation wraps the panel alone: restoring it after hydration would otherwise change a
   context above the page and make React render a streamed screen again. */
export function AssistantPanelSlot() {
  const control = useAssistant();
  const pathname = usePathname();
  if (control === undefined) return null;
  return (
    <ConversationProvider pathname={pathname} userId={control.userId}>
      <AssistantPanel />
    </ConversationProvider>
  );
}

function AssistantPanel() {
  const control = useAssistant();
  const conversation = useConversation();
  const builder = useBuilderAssist();
  const screenSubject = useScreenSubject();
  const inBuilder = isBuilderPath(usePathname());
  const modal = control?.open === true && control.mode !== "dock" && !inBuilder;

  // Apply inert to every sibling along the panel's path to body so modal behavior covers all underlying
  // content.
  useEffect(() => {
    const panel = document.getElementById(PANEL_ID);
    if (panel === null) return undefined;
    const behind: HTMLElement[] = [];
    for (let node = panel as HTMLElement | null; node !== null && node !== document.body;) {
      const parent: HTMLElement | null = node.parentElement;
      for (const sibling of parent?.children ?? []) {
        if (sibling !== node && sibling instanceof HTMLElement) behind.push(sibling);
      }
      node = parent;
    }
    for (const element of behind) element.inert = modal;
    return () => {
      for (const element of behind) element.inert = false;
    };
  }, [modal]);

  if (control === undefined || inBuilder) return null;
  const { mode, width, limit } = control;
  // Keep the closed panel mounted and hidden so in-progress turns survive closing it.
  const closed = !control.open;
  // The builder holds the title as it is being edited; every other screen publishes its own
  // subject, and a form or workspace screen would otherwise be named by its id.
  const subject =
    builder === undefined ? screenSubject : builder.draft.title[builder.draft.defaultLocale];

  const onKeyDown = (event: ReactKeyboardEvent<HTMLDivElement>): void => {
    // inert removes background stops but does not wrap focus; keep explicit Tab wrapping inside the modal.
    if (event.key === "Tab" && mode !== "dock") {
      wrapTab(event);
      return;
    }
    if (event.key !== "Escape") return;
    const tip = document.querySelector('[data-testid="qcms-assist-tip"]') !== null;
    event.stopPropagation();
    // Let an open tooltip consume Escape before an action that moves focus, preserving hover-content dismissal
    // behavior.
    if (mode === "expanded") {
      control.toggleExpanded();
      document.querySelector<HTMLElement>('[data-testid="qcms-assistant-expand"]')?.focus();
      return;
    }
    if (tip) return;
    if (mode === "sheet") {
      control.close();
      return;
    }
    // The content container needs a temporary tab index before Escape can return focus to it.
    const main = document.querySelector<HTMLElement>("main");
    if (main === null) return;
    main.tabIndex = -1;
    main.focus();
  };

  return (
    <div
      id={PANEL_ID}
      className="qcms-assistant"
      data-testid="qcms-assistant-panel"
      data-mode={mode}
      hidden={closed}
      role={mode === "dock" ? "complementary" : "dialog"}
      aria-modal={mode === "dock" ? undefined : true}
      aria-labelledby={`${PANEL_ID}-name`}
      onKeyDown={onKeyDown}
      style={
        mode === "dock" ? ({ "--assistant-w": `${String(width)}px` } as CSSProperties) : undefined
      }
    >
      {mode === "dock" && (
        <ResizeEdge
          side="start"
          width={width}
          limit={limit}
          className="qcms-assistant__edge"
          testId="qcms-assistant-edge"
          onResize={control.resize}
        />
      )}
      <div className="qcms-assistant__header">
        <AssistMark size={24} working={control.working} id={`${PANEL_ID}-name`} />
        <span className="qcms-tag" data-testid="qcms-assistant-context">
          {contextChipLabel(control.screen, subject)}
        </span>
        <div className="qcms-assistant__controls">
          <AssistIconButton
            label={t("agent.new")}
            testId="qcms-assistant-new"
            onPress={() => {
              conversation.restart();
              control.announce(t("agent.new.announce"));
            }}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M12 5v14M5 12h14" strokeLinecap="round" />
            </svg>
          </AssistIconButton>
          {mode !== "sheet" && (
            <AssistIconButton
              label={t(mode === "expanded" ? "agent.collapse" : "agent.expand")}
              testId="qcms-assistant-expand"
              pressed={mode === "expanded"}
              controls={PANEL_ID}
              onPress={control.toggleExpanded}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path
                  d={mode === "expanded" ? "M9 4v5H4M15 20v-5h5" : "M4 9V4h5M20 15v5h-5"}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
            </AssistIconButton>
          )}
          <PaneWidthMenu
            menuLabel={t("agent.width.legend")}
            width={width}
            limit={limit}
            testId="qcms-assistant-help"
            header={t("agent.help.shortcut")}
            onResize={control.resize}
          />
          <AssistIconButton
            label={t("agent.close")}
            testId="qcms-assistant-close"
            onPress={control.close}
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
            </svg>
          </AssistIconButton>
        </div>
      </div>
      <div className="qcms-assistant__body">
        <AssistantConversation
          key={conversation.id}
          screen={control.screen}
          environment={control.environment}
          conversation={conversation}
          builder={builder}
          composerRef={control.composerRef}
          onWorkingChange={control.setWorking}
          onAnnounce={control.announce}
        />
      </div>
      <p
        className="qcms-visually-hidden"
        role="status"
        data-testid="qcms-assistant-live"
        aria-busy={control.working}
      >
        {control.announcement}
      </p>
    </div>
  );
}
