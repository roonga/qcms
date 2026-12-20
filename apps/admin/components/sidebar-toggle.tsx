"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { usePathname } from "next/navigation";

import { useAssistant } from "@/lib/agent/panel-context";
import { announce } from "@/lib/announce";
import { t } from "@/lib/i18n/en";
import { valueStore, type ValueStore } from "@/lib/value-store";
import {
  isRailShortcut,
  RAIL_REGION_ID,
  RAIL_TOGGLE_ID,
  SIDEBAR_ATTRIBUTE,
  SIDEBAR_HOLD_ATTRIBUTE,
  SIDEBAR_QUERY,
  sidebarCookie,
  sidebarHidden,
  type SidebarSetting,
} from "@/lib/sidebar";

export interface SidebarControl {
  readonly setting: SidebarSetting;
  readonly hidden: boolean;
  readonly setSetting: (next: SidebarSetting) => void;
  /* A temporary width hold must never overwrite the operator's persisted sidebar choice. */
  readonly hold: (held: boolean) => void;
}

/* The hold is a store, not context state: the assistant sets it on mount, above the screen's
   streamed boundaries (issue #1531). */
interface SidebarContextValue {
  readonly setting: SidebarSetting;
  readonly held: ValueStore<boolean>;
  readonly setSetting: (next: SidebarSetting) => void;
  readonly hold: (held: boolean) => void;
}

const NEVER_HELD = valueStore(false);

const INERT: SidebarContextValue = {
  setting: "shown",
  held: NEVER_HELD,
  setSetting: () => undefined,
  hold: () => undefined,
};

const SidebarContext = createContext<SidebarContextValue>(INERT);

function notHeld(): boolean {
  return false;
}

function typingOutsideRail(): boolean {
  const active = document.activeElement;
  const typing =
    active instanceof HTMLInputElement ||
    active instanceof HTMLTextAreaElement ||
    active instanceof HTMLSelectElement ||
    (active instanceof HTMLElement && active.isContentEditable);
  return typing && document.getElementById(RAIL_REGION_ID)?.contains(active) !== true;
}

export function SidebarProvider({
  setting,
  secureCookies,
  children,
}: {
  readonly setting: SidebarSetting;
  readonly secureCookies: boolean;
  readonly children: ReactNode;
}) {
  const [chosen, setChosen] = useState(setting);
  const held = useMemo(() => valueStore(false), []);

  const setSetting = useCallback(
    (next: SidebarSetting) => {
      // Collapsing hides the rail's contents, so focus inside them would be lost.
      if (next === "hidden") {
        const rail = document.getElementById(RAIL_REGION_ID);
        if (rail?.contains(document.activeElement) === true) {
          document.getElementById(RAIL_TOGGLE_ID)?.focus();
        }
      }
      setChosen(next);
      document.documentElement.setAttribute(SIDEBAR_ATTRIBUTE, next);
      try {
        document.cookie = sidebarCookie(next, secureCookies);
      } catch {
        // Without the cookie the choice lasts until the next full load.
      }
    },
    [secureCookies],
  );

  // Keep hold's identity stable: changing it would rerun the assistant effect, whose setHeld would schedule
  // another render.
  const hold = useCallback(
    (next: boolean) => {
      held.set(next);
      if (next) document.documentElement.setAttribute(SIDEBAR_HOLD_ATTRIBUTE, "hidden");
      else document.documentElement.removeAttribute(SIDEBAR_HOLD_ATTRIBUTE);
    },
    [held],
  );

  const control = useMemo<SidebarContextValue>(
    () => ({ setting: chosen, held, setSetting, hold }),
    [chosen, held, hold, setSetting],
  );

  return <SidebarContext.Provider value={control}>{children}</SidebarContext.Provider>;
}

export function useSidebar(): SidebarControl {
  const { setting, held, setSetting, hold } = useContext(SidebarContext);
  const holding = useSyncExternalStore(held.subscribe, held.get, notHeld);
  return useMemo(
    () => ({ setting, hidden: sidebarHidden(setting, holding), setSetting, hold }),
    [setting, holding, setSetting, hold],
  );
}

/** The collapsed rail's own way back: the whole strip, drawn only while it is collapsed. */
export function RailExpand() {
  const { setSetting } = useSidebar();
  const assistant = useAssistant();
  return (
    <button
      type="button"
      className="qcms-rail__expand"
      data-testid="qcms-rail-expand"
      aria-label={t("rail.expand")}
      title={t("rail.expand")}
      onClick={() => {
        setSetting("shown");
        if (assistant?.open === true) {
          assistant.close();
          announce(t("agent.sidebar.shown"));
        }
        // The strip leaves with the collapse, so focus goes to the control that stays.
        document.getElementById(RAIL_TOGGLE_ID)?.focus();
      }}
    >
      <svg
        viewBox="0 0 24 24"
        width={20}
        height={20}
        fill="none"
        stroke="currentColor"
        strokeWidth={1.75}
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M5 7h14M5 12h14M5 17h14" />
      </svg>
      <svg
        className="qcms-rail__expand-arrow"
        viewBox="0 0 24 24"
        width={16}
        height={16}
        fill="none"
        stroke="currentColor"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M9 6l6 6-6 6" />
      </svg>
    </button>
  );
}

/** The top bar's one rail control, also pressed by Alt+Shift+S. */
export function RailToggle() {
  const { hidden, setSetting } = useSidebar();
  const assistant = useAssistant();
  const pathname = usePathname();
  /* A screen that draws no rail still carries the bar's toggle, so the bar does not shift, but it
     controls nothing there and must not name a region that is absent (axe aria-valid-attr-value). */
  const [rail, setRail] = useState(true);
  useEffect(() => {
    setRail(document.getElementById(RAIL_REGION_ID) !== null);
  }, [pathname]);

  const toggle = useCallback(() => {
    if (!hidden) {
      setSetting("hidden");
      return;
    }
    setSetting("shown");
    // A rail held collapsed by the open assistant returns only once the assistant closes.
    if (assistant?.open === true) {
      assistant.close();
      announce(t("agent.sidebar.shown"));
    }
  }, [assistant, hidden, setSetting]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (!isRailShortcut(event) || typingOutsideRail()) return;
      // The toggle is hidden below the breakpoint, so the chord must not persist a choice nobody can see.
      if (!window.matchMedia(SIDEBAR_QUERY).matches) return;
      event.preventDefault();
      toggle();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [toggle]);

  const label = hidden ? t("rail.expand") : t("rail.collapse");
  return (
    <button
      id={RAIL_TOGGLE_ID}
      type="button"
      className="qcms-railtoggle"
      data-testid="qcms-rail-toggle"
      aria-label={label}
      {...(rail ? { "aria-controls": RAIL_REGION_ID, "aria-expanded": !hidden } : {})}
      aria-keyshortcuts="Alt+Shift+S"
      title={t("rail.toggle.title", { action: label })}
      onClick={toggle}
    >
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <rect
          x="2.75"
          y="3.75"
          width="14.5"
          height="12.5"
          rx="2"
          stroke="currentColor"
          strokeWidth="1.5"
        />
        <path d="M7.5 3.75v12.5" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </button>
  );
}
