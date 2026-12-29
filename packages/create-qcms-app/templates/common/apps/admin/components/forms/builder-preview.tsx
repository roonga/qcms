"use client";

import type { Appearance } from "@roonga/qcms-core";
import { A2UIStepRenderer, documentForVisible, type A2UIStepDocument } from "@roonga/qcms-ui";
import { contentLanguage } from "@roonga/qcms-ui/messages";
import { instanceIdOfField } from "@roonga/qcms-ui/repeat-node";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
  type PointerEvent,
  type RefObject,
} from "react";

import { Alert } from "@/components/kit";
import { UnsavedGuard } from "@/components/unsaved-guard";
import { AppearanceDrawer, type FaceChoice } from "@/components/forms/appearance-drawer";
import { usePreviewLocale } from "@/components/locale-context";
import { PreviewSurface } from "@/components/preview-theme-island";
import {
  PreviewPortalChrome,
  type PreviewBrand,
  type PreviewProgressMode,
  type PreviewStepNav,
} from "@/components/forms/preview-portal-chrome";
import { PreviewErrorSummary } from "@/components/forms/preview-error-summary";
import { PreviewDraftBanner, PreviewRejectedPanel } from "@/components/forms/preview-draft-chrome";
import { PreviewInstanceCounts } from "@/components/forms/preview-instance-counts";
import { PreviewToolbar } from "@/components/forms/preview-toolbar";
import { usePreviewValidation } from "@/components/forms/use-preview-validation";
import type { NewWorkspaceTheme, ThemeOption, ThemeSeed } from "@/lib/forms/appearance-edit";
import { sameAppearance } from "@/lib/forms/appearance-edit";
import { useSeededAppearance } from "@/lib/forms/appearance-seed";
import { useSidebar } from "@/components/sidebar-toggle";
import { RAIL_REGION_ID, SIDEBAR_QUERY } from "@/lib/sidebar";
import type {
  CreateThemeState,
  DeriveThemeState,
  ThemePaletteState,
  UploadLogoState,
  SaveAppearanceState,
} from "@/lib/forms/builder-state";
import { useHeldHandOff, type HeldHandOff } from "@/lib/agent/waiting";
import { proposedMarkers, type ProposedMarker } from "@/lib/agent/held-markers";
import { overlayDraft, proposedIds, type HeldState } from "@/lib/agent/held-proposal";
import { publishHeld, useHeldSnapshot } from "@/lib/agent/held-store";
import {
  derivedThemeFact,
  layoutFindings,
  layoutReportFact,
  selectionFact,
} from "@/lib/agent/builder-facts";
import {
  publishDerivedTheme,
  publishLayout,
  publishSelection,
  useBuilderFacts,
} from "@/lib/agent/builder-facts-store";
import { QUESTION_ATTRIBUTE, measureStep, undrawn } from "@/lib/forms/layout-collector";
import {
  INITIAL_LOOK,
  surfaceClasses,
  surfaceTokens,
  type PreviewLook,
} from "@/lib/forms/preview-appearance";
import {
  INITIAL_FRAME,
  RESPONSIVE_DEVICE,
  deviceKind,
  frameSize,
  zoomPercent,
  type FrameState,
  type Size,
} from "@/lib/forms/preview-devices";
import { messageForIssue } from "@/lib/forms/issues";
import { formLogoSrc } from "@/lib/forms/logo";
import {
  builderSubjectName,
  serverBuilderSubjectName,
  subscribeBuilderSubject,
} from "@/lib/shell/builder-subject";
import { forgetLogoFailures } from "@/lib/forms/logo-failures";
import { questionLabelInStep } from "@/lib/forms/preview-labels";
import { previewRail } from "@/lib/forms/preview-rail";
import {
  previewInstanceLabel,
  previewViewNarrowing,
  previewViews,
} from "@/lib/forms/preview-views";
import type { DraftForm } from "@/lib/forms/types";
import { DEFAULT_LOCALE, formatList } from "@/lib/i18n/format";
import { t } from "@/lib/i18n";
import { PREVIEW_RENDERER_MESSAGES } from "@/lib/i18n/preview-messages";
import type { PreviewTheme } from "@/lib/preview-theme";

import {
  hasSteps,
  hasVisibleQuestion,
  rosterRecord,
  useDraftPreview,
  type DraftPreviewAction,
} from "./draft-preview";

const FALLBACK_PANE: Size = { width: 1024, height: 768 };

/** The app's own polarity: its explicit class, else the system's, as the app's Auto resolves it. */
function appPolarity(): PreviewLook["polarity"] {
  const root = document.documentElement.classList;
  if (root.contains("dark")) return "dark";
  if (root.contains("light")) return "light";
  return window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

function subscribeDocked(listener: () => void): () => void {
  const query = window.matchMedia(SIDEBAR_QUERY);
  query.addEventListener("change", listener);
  return () => {
    query.removeEventListener("change", listener);
  };
}

function isDockedWidth(): boolean {
  return window.matchMedia(SIDEBAR_QUERY).matches;
}

/** The server cannot know the width; the sheet draws the first paint and this follows on hydration. */
function dockedOnServer(): boolean {
  return true;
}

interface Outline {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** How far from the bottom the step may end and still read as all on show, in frame pixels. */
const MORE_BELOW_SLACK = 4;

function outlineOf(wrapper: Element, frame: HTMLElement, scale: number): Outline | undefined {
  const origin = frame.getBoundingClientRect();
  const rects = Array.from(wrapper.children)
    .filter((child) => !undrawn(child))
    .map((child) => child.getBoundingClientRect())
    .filter((rect) => rect.width > 0 || rect.height > 0);
  if (rects.length === 0) return undefined;
  const left = Math.min(...rects.map((rect) => rect.left));
  const top = Math.min(...rects.map((rect) => rect.top));
  const right = Math.max(...rects.map((rect) => rect.right));
  const bottom = Math.max(...rects.map((rect) => rect.bottom));
  return {
    left: (left - origin.left) / scale,
    top: (top - origin.top) / scale,
    width: (right - left) / scale,
    height: (bottom - top) / scale,
  };
}

function questionAt(target: EventTarget | null): Element | undefined {
  return target instanceof Element
    ? (target.closest(`[${QUESTION_ATTRIBUTE}]`) ?? undefined)
    : undefined;
}

function labelOf(wrapper: Element): string {
  const label = wrapper.querySelector("label, legend");
  return (label?.textContent ?? "").replaceAll(/\s+/gu, " ").trim();
}

function progressText(current: number, total: number, label: string | undefined): string {
  if (label === undefined) return t("builder.preview.portal.step", { current, total });
  return t("builder.preview.portal.stepNamed", { current, total, label });
}

/* A scrollbar appearing or leaving changes the client box without always resizing the observed one, so the
   box is also read again whenever `settle` changes, once the frame has been laid out at its new zoom. */
function useStageSize(settle: unknown): {
  readonly ref: (node: HTMLDivElement | null) => void;
  size: Size;
} {
  const [size, setSize] = useState<Size>(FALLBACK_PANE);
  const observer = useRef<ResizeObserver | undefined>(undefined);
  const node = useRef<HTMLDivElement | null>(null);
  const read = useCallback((): void => {
    const current = node.current;
    if (current === null) return;
    const next = { width: current.clientWidth, height: current.clientHeight };
    setSize((previous) =>
      previous.width === next.width && previous.height === next.height ? previous : next,
    );
  }, []);
  const ref = useCallback(
    (element: HTMLDivElement | null) => {
      observer.current?.disconnect();
      node.current = element;
      if (element === null) return;
      read();
      observer.current = new ResizeObserver(read);
      observer.current.observe(element);
    },
    [read],
  );
  useLayoutEffect(() => {
    read();
    const handle = requestAnimationFrame(read);
    return () => {
      cancelAnimationFrame(handle);
    };
  }, [read, settle]);
  return { ref, size };
}

export interface BuilderPreviewSource {
  readonly draft: DraftForm | null;
  readonly preview: DraftPreviewAction;
  /** The deployment's respondent theme, which a draft with no appearance previews in. */
  readonly defaultTheme: PreviewTheme;
  readonly appearance: Appearance | null;
  /** The deployment's portal brand. A draft with an appearance shows its own logo instead, as the portal does, read from the admin's own origin. */
  readonly brand: PreviewBrand;
  /** The shipped themes and this workspace's own, which the drawer's Theme row offers. */
  readonly themes: readonly ThemeOption[];
  readonly faces: readonly FaceChoice[];
  /** Set by the workspace: the drawer shows the reason and attempts no save. */
  readonly appearanceLocked: boolean;
  /** `QCMS_FLAG_THEME_DERIVE`, read on the server: with it off the drawer offers no derive row. */
  readonly deriveEnabled: boolean;
  readonly saveAppearance: (appearance: unknown) => Promise<SaveAppearanceState>;
  /** The API makes the one outbound fetch, under SEC-18; nothing in the browser reaches the site. */
  readonly deriveTheme: (url: string) => Promise<DeriveThemeState>;
  /** Palettes for colours the person chose. No address and no fetch, so the flag does not gate it. */
  readonly themePalette: (seed: ThemeSeed) => Promise<ThemePaletteState>;
  /** Stores an image the person picked as this form's logo. */
  readonly uploadLogo?: ((bytesBase64: string) => Promise<UploadLogoState>) | undefined;
  readonly createTheme: (theme: NewWorkspaceTheme) => Promise<CreateThemeState>;
}

/** A hold the API refused itself, which no later preview can take either. */
const HOLD_REFUSAL = /^AGENT_HOLD_/u;

/**
 * The stored draft with the held proposal placed on it, previewed with the proposal's own
 * definitions. A preview the proposal cannot pass falls back to the stored draft and says why.
 */
function useHeldOverlay(
  draft: DraftForm,
  held: HeldState | undefined,
  preview: DraftPreviewAction,
) {
  const key =
    held === undefined
      ? ""
      : `${held.proposal.holdId}:${held.proposal.steps.map((step) => String(step.n)).join(",")}`;
  const [failed, setFailed] = useState<{ readonly key: string; readonly message: string }>();
  const usable =
    held !== undefined && held.refused === undefined && failed?.key !== key ? held : undefined;
  const shown = useMemo(
    () => (usable === undefined ? draft : overlayDraft(draft, usable)),
    [draft, usable],
  );
  const previewAction = useCallback<DraftPreviewAction>(
    async (input) => {
      if (usable === undefined) return preview(input);
      const result = await preview({ ...input, proposed: usable.proposal });
      if (result.status === "ok") return result;
      if (HOLD_REFUSAL.test(result.code ?? "")) {
        publishHeld({ ...usable, refused: result.message ?? "" });
      }
      setFailed({ key, message: result.message ?? "" });
      return result;
    },
    [key, preview, usable],
  );
  const proposed = useMemo(() => proposedIds(usable), [usable]);
  return {
    shown,
    previewAction,
    proposed,
    heldProblem: held !== undefined && failed?.key === key ? failed.message : undefined,
  };
}

/** The builder's preview: the draft as a respondent sees it, in a device frame the toolbar drives. */
/**
 * The appearance editor's place. Wide enough, it is a column remembered open or closed; narrower,
 * it lies over the preview, opens only when asked and is never remembered.
 */
function useAppearancePane(boxWide: boolean) {
  const { hidden, setSetting } = useSidebar();
  const [disclosed, setDisclosed] = useState(false);
  const viewportDocked = useSyncExternalStore(subscribeDocked, isDockedWidth, dockedOnServer);
  const dockedWidth = viewportDocked && boxWide;
  const drawerShown = dockedWidth ? !hidden : disclosed;
  const drawerDocked = dockedWidth && !hidden;
  const openedByAuthor = useRef(false);

  const closeDrawer = useCallback((): void => {
    setDisclosed(false);
  }, []);

  /** A hand-off shows the editor: the column through the rail's own setting, the disclosure by opening. */
  const revealDrawer = useCallback((): void => {
    openedByAuthor.current = true;
    if (dockedWidth) setSetting("shown");
    else setDisclosed(true);
  }, [dockedWidth, setSetting]);

  return {
    dockedWidth,
    drawerShown,
    drawerDocked,
    openedByAuthor,
    closeDrawer,
    setDisclosed,
    revealDrawer,
  };
}

/** Whether the preview's own box is at least `min` wide, so a narrow box can stack the editor above. */
function useBoxWide(ref: RefObject<HTMLDivElement | null>, min: number | undefined): boolean {
  const [wide, setWide] = useState(true);
  useLayoutEffect(() => {
    const node = ref.current;
    if (node === null || min === undefined) {
      setWide(true);
      return;
    }
    const read = (): void => {
      setWide(node.getBoundingClientRect().width >= min);
    };
    read();
    const observer = new ResizeObserver(read);
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, [ref, min]);
  return wide;
}

/** The editor's place: the rail's column from the sidebar breakpoint, its disclosure below it. */
function AppearanceRail({
  wide,
  shown,
  onDisclose,
  onExpand,
  children,
}: {
  readonly wide: boolean;
  readonly shown: boolean;
  readonly onDisclose: (open: boolean) => void;
  /** Collapsed, the whole strip is the way back. */
  readonly onExpand: () => void;
  readonly children: ReactNode;
}) {
  if (wide) {
    return (
      <div
        id={RAIL_REGION_ID}
        className="qcms-arail"
        data-testid="qcms-appearance-rail"
        data-state={shown ? "shown" : "hidden"}
      >
        {shown ? (
          children
        ) : (
          <button
            type="button"
            className="qcms-arail__expand"
            aria-label={t("appearance.rail.expand")}
            title={t("appearance.rail.expand")}
            data-testid="qcms-appearance-rail-expand"
            onClick={onExpand}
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
              <path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h11M19 17h1" />
              <circle cx="15" cy="7" r="2" />
              <circle cx="9" cy="12" r="2" />
              <circle cx="17" cy="17" r="2" />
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
        )}
      </div>
    );
  }
  return (
    <details
      id={RAIL_REGION_ID}
      className="qcms-arail qcms-arail--disclosure"
      data-testid="qcms-appearance-rail"
      open={shown}
      onToggle={(event) => {
        onDisclose(event.currentTarget.open);
      }}
    >
      <summary className="qcms-rail__summary" aria-expanded={shown}>
        <span className="qcms-rail__summary-text">{t("appearance.drawer.heading")}</span>
        <span className="qcms-rail__chevron" aria-hidden="true">
          {"\u203a"}
        </span>
      </summary>
      {shown && children}
    </details>
  );
}

function keepsUnsavedLook(dirty: boolean, locked: boolean): boolean {
  return dirty && !locked;
}

function useRevealOn(handOff: unknown, reveal: () => void): void {
  useEffect(() => {
    if (handOff !== undefined) reveal();
  }, [handOff, reveal]);
}

/** Whether the step runs on below the frame's bottom edge, re-read after every render. */
function useMoreBelow(surfaceRef: RefObject<HTMLDivElement | null>): boolean {
  const [moreBelow, setMoreBelow] = useState(false);
  useLayoutEffect(() => {
    const surface = surfaceRef.current;
    setMoreBelow(
      surface !== null &&
        surface.scrollHeight - surface.clientHeight - surface.scrollTop > MORE_BELOW_SLACK,
    );
  });
  return moreBelow;
}

function useForgetLogoFailuresOnChange(stored: Appearance | null): void {
  const seen = useRef(stored);
  useEffect(() => {
    if (seen.current === stored) return;
    seen.current = stored;
    forgetLogoFailures();
  }, [stored]);
}

type SetLook = (update: (current: PreviewLook) => PreviewLook) => void;

/** The preview opens as the app looks and follows the app's toggle; the toolbar's own choice
 * holds until the app's mode next changes. */
function useFollowAppPolarity(setLook: SetLook): void {
  useEffect(() => {
    let shown = appPolarity();
    setLook((current) => ({ ...current, polarity: shown }));
    const follow = (): void => {
      const next = appPolarity();
      if (next === shown) return;
      shown = next;
      setLook((current) => ({ ...current, polarity: next }));
    };
    const observer = new MutationObserver(follow);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });
    const system = window.matchMedia("(prefers-color-scheme: dark)");
    system.addEventListener("change", follow);
    return () => {
      observer.disconnect();
      system.removeEventListener("change", follow);
    };
  }, [setLook]);
}

function publishIfDerived(
  formId: string,
  state: Awaited<ReturnType<BuilderPreviewSource["deriveTheme"]>>,
): void {
  if (state.status !== "derived") return;
  publishDerivedTheme(
    derivedThemeFact({
      formId,
      palettes: state.derived.palettes,
      face: state.derived.face,
      pageTint: state.derived.pageTint,
      logoKey: state.derived.logoKey,
      corrections: state.derived.corrections,
      tintDropped: state.derived.tintDropped,
    }),
  );
}

async function keepAppearance(
  save: BuilderPreviewSource["saveAppearance"],
  next: Appearance | null,
  latest: () => Appearance | null,
  settle: () => void,
): ReturnType<BuilderPreviewSource["saveAppearance"]> {
  const saved = await save(next);
  if (saved.status === "saved") {
    if (sameAppearance(next, latest())) settle();
    forgetLogoFailures();
  }
  return saved;
}

function useAppearanceHandOffs(revealDrawer: () => void) {
  const [deriveHandOff, deriveTaken] = useHeldHandOff("appearance.derive");
  const [saveHandOff, saveTaken] = useHeldHandOff("appearance.themeSave");

  const handedOffAddress = useMemo(() => {
    const found = handedOff(deriveHandOff, "url");
    return found && { url: found.value, nonce: found.nonce };
  }, [deriveHandOff]);

  const handedOffThemeName = useMemo(() => {
    const found = handedOff(saveHandOff, "name");
    return found && { name: found.value, nonce: found.nonce };
  }, [saveHandOff]);

  /* The API withholds the derive kind while its flag is off, so no hand-off can arrive without
     a website row. If one does, the drawer still opens and the row takes the address without
     fetching, rather than the step starting and the screen saying nothing. */
  useRevealOn(deriveHandOff, revealDrawer);
  useRevealOn(saveHandOff, revealDrawer);
  return { handedOffAddress, handedOffThemeName, deriveTaken, saveTaken };
}

function PreviewStatus({
  inspecting,
  submitted,
  announcement,
  shown,
  state,
  heldProblem,
  badges,
  editorChrome,
}: {
  readonly editorChrome: boolean;
  readonly inspecting: boolean;
  readonly submitted: boolean;
  readonly announcement: { readonly text: string; readonly count: number };
  readonly shown: DraftForm;
  readonly state: ReturnType<typeof useDraftPreview>["state"];
  readonly heldProblem: string | undefined;
  readonly badges: readonly ProposedMarker[];
}) {
  return (
    <div
      aria-live="polite"
      className="qcms-builder-preview__status"
      data-testid={editorChrome ? "qcms-preview-status" : undefined}
    >
      {inspecting && <p>{t("builder.preview.inspectHint")}</p>}
      {submitted && (
        <p data-testid="qcms-builder-preview-submitted">{t("builder.preview.notStored")}</p>
      )}
      {announcement.text !== "" && (
        <p key={announcement.count} className="sr-only">
          {announcement.text}
        </p>
      )}
      {!hasSteps(shown) && (
        <p data-testid="qcms-builder-preview-no-steps">{t("builder.preview.noSteps")}</p>
      )}
      {state.status === "loading" && <p>{t("builder.preview.loading")}</p>}
      {heldProblem !== undefined && (
        <p data-testid="qcms-builder-held-preview-failed">
          {t("builder.held.previewFailed", { message: heldProblem })}
        </p>
      )}
      {badges.length > 0 && (
        <p className="sr-only">
          {t("builder.held.onStep", {
            labels: formatList(
              badges.map((badge) => badge.label),
              DEFAULT_LOCALE,
            ),
          })}
        </p>
      )}
      {state.status === "rejected" && editorChrome && (
        <p className="sr-only">
          {t("forms.preview.unavailableAnnounce", { count: (state.issues ?? []).length })}
        </p>
      )}
      {state.status === "rejected" && !editorChrome && (
        <>
          <p>{t("builder.preview.unavailable")}</p>
          <ul className="qcms-builder-preview__issues" data-testid="qcms-builder-preview-issues">
            {(state.issues ?? []).map((issue, at) => (
              <li key={`${issue.code}:${String(at)}`}>{messageForIssue(issue, shown)}</li>
            ))}
          </ul>
        </>
      )}
      {state.status === "error" && (
        <Alert variant="error">
          {t("builder.preview.failed", { message: state.message ?? "" })}
        </Alert>
      )}
    </div>
  );
}

function selectedOutlineIn(
  frameNode: HTMLElement | null,
  selected: ReturnType<typeof useBuilderFacts>["selection"],
  scale: number,
): Outline | undefined {
  if (frameNode === null || selected === undefined) return undefined;
  const wrapper = Array.from(frameNode.querySelectorAll(`[${QUESTION_ATTRIBUTE}]`)).find(
    (candidate) =>
      candidate.getAttribute(QUESTION_ATTRIBUTE) === selected.questionId &&
      instanceIdOfField(candidate.getAttribute("data-qcms-field") ?? "") === selected.instanceId,
  );
  return wrapper === undefined ? undefined : outlineOf(wrapper, frameNode, scale);
}

function deviceStyles(
  fills: boolean,
  size: { readonly width: number; readonly height: number },
  scale: number,
): { readonly frameStyle: CSSProperties; readonly boxStyle: CSSProperties } {
  // The respondent's `dvh`, which the portal's chrome sizes against, is the frame's height.
  const viewport = { "--qcms-frame-dvh": `${String(size.height / 100)}px` } as CSSProperties;
  if (fills) return { frameStyle: viewport, boxStyle: {} };
  return {
    frameStyle: {
      ...viewport,
      inlineSize: `${String(size.width)}px`,
      blockSize: `${String(size.height)}px`,
      transform: scale === 1 ? undefined : `scale(${String(scale)})`,
    },
    boxStyle: {
      inlineSize: `${String(Math.floor(size.width * scale))}px`,
      blockSize: `${String(Math.floor(size.height * scale))}px`,
    },
  };
}

function handedOff(
  held: HeldHandOff | undefined,
  field: string,
): { readonly value: string; readonly nonce: number } | undefined {
  const value = held?.fields[field];
  return held === undefined || value === undefined ? undefined : { value, nonce: held.nonce };
}

export function BuilderPreview({
  formId,
  formName: givenName,
  draft,
  source,
  onAppearanceDocked,
  collapseBelow,
  editorChrome = false,
  appearanceHidden = false,
}: {
  readonly formId: string;
  /** The form's name where no builder page around the preview has published it. */
  readonly formName?: string | undefined;
  readonly draft: DraftForm;
  readonly source: BuilderPreviewSource;
  /** Told when the editor takes a column of its own, which the assistant pane gives way to. */
  readonly onAppearanceDocked?: (docked: boolean) => void;
  /** Below this box width in pixels the editor stacks above the preview, whatever the viewport. */
  readonly collapseBelow?: number;
  /** The Editor's Preview tab: the draft banner, instance counts, status panel, step line, notes and stamps. */
  readonly editorChrome?: boolean;
  /** No draft is open, so there is nothing to save a theme into. */
  readonly appearanceHidden?: boolean;
}) {
  const { preview, defaultTheme, brand, themes, faces, appearanceLocked, saveAppearance } = source;
  const storedName = useSyncExternalStore(
    subscribeBuilderSubject,
    builderSubjectName,
    serverBuilderSubjectName,
  );
  const formName = givenName ?? storedName;
  const { createTheme } = source;
  const previewLocale = usePreviewLocale();
  const formLanguage = useMemo(() => contentLanguage(draft.defaultLocale), [draft.defaultLocale]);
  const held = useHeldSnapshot();
  const { shown, previewAction, heldProblem, proposed } = useHeldOverlay(draft, held, preview);
  const { answers, state, counts, setCounts, groups, handleChange, clearAnswers, validate } =
    useDraftPreview(shown, previewAction);
  /* The drawer's changes render here before they are saved, which is what makes the preview
     live, and the stored draft re-seeds it when a turn's own edit or its Undo changes it. */
  const stored = useSeededAppearance(source.appearance);
  const appearance = stored.appearance;
  const latestLook = useRef(appearance);
  useEffect(() => {
    latestLook.current = appearance;
  });
  useForgetLogoFailuresOnChange(source.appearance);
  const rootRef = useRef<HTMLDivElement>(null);
  const boxWide = useBoxWide(rootRef, collapseBelow);
  const {
    dockedWidth,
    drawerShown,
    drawerDocked,
    openedByAuthor,
    closeDrawer,
    setDisclosed,
    revealDrawer,
  } = useAppearancePane(boxWide);
  useEffect(() => {
    onAppearanceDocked?.(drawerDocked && !appearanceHidden);
  }, [appearanceHidden, drawerDocked, onAppearanceDocked]);
  const [frame, setFrame] = useState<FrameState>(INITIAL_FRAME);
  const [look, setLook] = useState<PreviewLook>(INITIAL_LOOK);
  useFollowAppPolarity(setLook);
  const [inspecting, setInspecting] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [submitted, setSubmitted] = useState(false);
  const summaryRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<Outline>();
  const [selectedOutline, setSelectedOutline] = useState<Outline>();
  const [badges, setBadges] = useState<readonly ProposedMarker[]>([]);
  const [announcement, setAnnounced] = useState({ text: "", count: 0 });
  // A new node per announcement, so a repeat of the same words is still a change the region reads.
  const setAnnouncement = useCallback((text: string) => {
    setAnnounced((previous) => ({ text, count: previous.count + 1 }));
  }, []);
  const stage = useStageSize(`${frame.device}:${frame.zoom}:${String(frame.rotated)}`);
  const frameRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const facts = useBuilderFacts();
  /* A confirmed `theme.derive` card hands its address to this drawer and nowhere else: the
     model never saw it, and the drawer opens so the person watches the fetch it asked for. The
     colours it answers are held as the builder's own fact, never read off the website. */
  const deriveTheme = useCallback(
    async (url: string) => {
      const state = await source.deriveTheme(url);
      publishIfDerived(formId, state);
      return state;
    },
    [formId, source],
  );

  const { handedOffAddress, handedOffThemeName, deriveTaken, saveTaken } =
    useAppearanceHandOffs(revealDrawer);

  const size = frameSize(frame, stage.size);
  const percent = zoomPercent(frame, size, stage.size);
  const scale = percent / 100;
  const kind = deviceKind(frame, size);

  const views = useMemo(
    () => previewViews(state.preview?.documents ?? [], state.preview?.flow),
    [state.preview],
  );
  const index = views.length === 0 ? 0 : Math.min(stepIndex, views.length - 1);
  const step = views[index]?.step;
  const served = useMemo(() => rosterRecord(state.preview?.flow.rosters ?? []), [state.preview]);
  const view = previewViewNarrowing(shown, views[index], served);
  const instanceLabel = previewInstanceLabel(shown, served, view);
  const narrowings = useMemo(
    () => views.map((candidate) => previewViewNarrowing(shown, candidate, served)),
    [shown, views, served],
  );
  const validation = usePreviewValidation({ state, views, narrowings, index, served, validate });
  const rail = useMemo(() => previewRail(shown, views, index), [shown, views, index]);
  const mode: PreviewProgressMode = appearance?.progress ?? "side-rail";
  const progress =
    step === undefined ? undefined : progressText(index + 1, views.length, instanceLabel);

  const [scrolled, setScrolled] = useState(0);
  useEffect(() => {
    const surface = surfaceRef.current;
    if (surface === null) return undefined;
    const onScroll = (): void => {
      setHovered(undefined);
      setScrolled((count) => count + 1);
    };
    surface.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      surface.removeEventListener("scroll", onScroll);
    };
  }, []);

  const moreBelow = useMoreBelow(surfaceRef);
  const unsavedLook = keepsUnsavedLook(stored.dirty, appearanceLocked);

  const selected = facts.selection;

  useLayoutEffect(() => {
    setSelectedOutline(selectedOutlineIn(frameRef.current, selected, scale));
  }, [selected, scale, size.width, size.height, state.preview, index, look, scrolled]);

  /* Drawn over the field's own wrapper rather than into the compiled document, so the preview
     renders exactly what publish would and the marker is the admin's alone. */
  useLayoutEffect(() => {
    const frameNode = frameRef.current;
    setBadges(
      frameNode === null
        ? []
        : proposedMarkers(
            frameNode,
            proposed,
            (wrapper) => outlineOf(wrapper, frameNode, scale),
            labelOf,
          ),
    );
  }, [proposed, scale, size.width, size.height, state.preview, index, look, scrolled, answers]);

  useEffect(() => {
    const surface = surfaceRef.current;
    if (surface === null || step === undefined) {
      publishLayout(undefined);
      return undefined;
    }
    const handle = requestAnimationFrame(() => {
      const measured = measureStep(surface, scale);
      publishLayout(
        layoutReportFact({
          formId,
          stepId: step.stepId,
          device: kind,
          viewport: { width: size.width, height: size.height },
          zoomPercent: percent,
          colorScheme: look.polarity,
          highContrast: look.highContrast,
          pageHeight: measured.pageHeight,
          findings: layoutFindings(measured.questions, size.width),
        }),
      );
    });
    return () => {
      cancelAnimationFrame(handle);
    };
  }, [formId, step, kind, size.width, size.height, percent, look, answers, state.preview, scale]);

  const select = useCallback(
    (wrapper: Element): void => {
      const questionId = wrapper.getAttribute(QUESTION_ATTRIBUTE) ?? "";
      const instanceId = instanceIdOfField(wrapper.getAttribute("data-qcms-field") ?? "");
      if (step === undefined) return;
      const fact = selectionFact({
        formId,
        stepId: step.stepId,
        questionId,
        instanceId,
        device: kind,
        viewport: size,
      });
      if (fact === undefined) return;
      const named = questionLabelInStep(step.root, questionId) ?? labelOf(wrapper);
      const label = named === "" ? questionId : named;
      publishSelection(fact, label);
      setAnnouncement(t("builder.selection.announce", { label }));
    },
    [formId, step, kind, size, setAnnouncement],
  );

  const stopInspecting = useCallback((): void => {
    setInspecting(false);
    setHovered(undefined);
    publishSelection(undefined);
  }, []);

  useEffect(() => {
    if (!inspecting) return;
    const onEscape = (event: globalThis.KeyboardEvent): void => {
      if (event.key === "Escape") stopInspecting();
    };
    document.addEventListener("keydown", onEscape);
    return () => {
      document.removeEventListener("keydown", onEscape);
    };
  }, [inspecting, stopInspecting]);

  const onClickCapture = (event: MouseEvent<HTMLDivElement>): void => {
    if (!inspecting) return;
    event.preventDefault();
    event.stopPropagation();
    const wrapper = questionAt(event.target);
    if (wrapper !== undefined) select(wrapper);
  };

  /* react-aria acts on press rather than click, so inspect has to hold the press back from the control too. */
  const holdPress = (event: PointerEvent<HTMLDivElement> | MouseEvent<HTMLDivElement>): void => {
    if (!inspecting) return;
    event.preventDefault();
    event.stopPropagation();
  };

  const onKeyDownCapture = (event: KeyboardEvent<HTMLDivElement>): void => {
    if (!inspecting || event.key !== "Enter") return;
    const wrapper = questionAt(event.target);
    if (wrapper === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    select(wrapper);
  };

  const onPointerMove = (event: MouseEvent<HTMLDivElement>): void => {
    const frameNode = frameRef.current;
    if (!inspecting || frameNode === null) return;
    const wrapper = questionAt(event.target);
    setHovered(wrapper === undefined ? undefined : outlineOf(wrapper, frameNode, scale));
  };

  const focusQuestion = (key: string): void => {
    const wrapper = Array.from(
      surfaceRef.current?.querySelectorAll(`[${QUESTION_ATTRIBUTE}]`) ?? [],
    ).find((candidate) => candidate.getAttribute("data-qcms-field") === key);
    const control = wrapper?.querySelector<HTMLElement>(
      "input, textarea, select, button, [tabindex]",
    );
    control?.focus();
  };

  const { clear: clearProblems, reveal: revealProblems } = validation;
  const pendingFocus = useRef<string | undefined>(undefined);
  const showStep = useCallback(
    (cursor: number): void => {
      setSubmitted(false);
      clearProblems();
      setStepIndex(Math.max(0, cursor));
    },
    [clearProblems],
  );

  const jumpToQuestion = (entry: {
    readonly questionId: string;
    readonly viewIndex?: number;
  }): void => {
    if (entry.viewIndex !== undefined && entry.viewIndex !== index) {
      pendingFocus.current = entry.questionId;
      showStep(entry.viewIndex);
      revealProblems();
      return;
    }
    focusQuestion(entry.questionId);
  };

  useEffect(() => {
    const key = pendingFocus.current;
    if (key === undefined) return;
    pendingFocus.current = undefined;
    focusQuestion(key);
  });

  const reset = (): void => {
    clearAnswers();
    showStep(0);
  };

  const finalStep = views.length === 0 || index >= views.length - 1;
  /* The preview is the form, so the form's own Back and Continue step it. Submit has nowhere to
     post, and a press that does nothing reads as a broken button, so it says so instead. */
  const nav: PreviewStepNav | undefined =
    step === undefined
      ? undefined
      : {
          canGoBack: index > 0,
          isFinalStep: finalStep,
          onBack: () => {
            showStep(index - 1);
          },
          onAdvance: () => {
            void validation.advance(
              () => {
                if (finalStep) setSubmitted(true);
                else showStep(index + 1);
              },
              { wholeForm: finalStep },
            );
          },
        };

  /* At its own scale the responsive frame IS the stage, so CSS fills it rather than a
     measured size: a size read off the stage's client box adds a scrollbar, the scrollbar
     shrinks the next measurement, and the frame chases it every animation frame. */
  const fills = frame.device === RESPONSIVE_DEVICE && percent === 100;
  const { frameStyle, boxStyle } = deviceStyles(fills, size, scale);

  return (
    <div
      ref={rootRef}
      className="qcms-builder-preview"
      data-testid="qcms-builder-preview-pane"
      data-qcms-layout-fact={facts.layout === undefined ? "" : JSON.stringify(facts.layout)}
      data-appearance={drawerShown ? "open" : "closed"}
    >
      {editorChrome && <h2 className="qcms-visually-hidden">{t("forms.preview.heading")}</h2>}
      {!appearanceHidden && (
        <AppearanceRail
          wide={dockedWidth}
          shown={drawerShown}
          onDisclose={setDisclosed}
          onExpand={revealDrawer}
        >
          <AppearanceDrawer
            appearance={appearance}
            defaultLook={themes.find((theme) => theme.key === `shipped:${defaultTheme}`)}
            themes={themes}
            faces={faces}
            locked={appearanceLocked}
            deriveEnabled={source.deriveEnabled}
            dirty={stored.dirty}
            autoFocus={openedByAuthor.current}
            handedOffAddress={handedOffAddress}
            handedOffThemeName={handedOffThemeName}
            onAddressTaken={deriveTaken}
            onThemeNameTaken={saveTaken}
            onDeriveDropped={() => {
              publishDerivedTheme(undefined);
            }}
            onDerive={deriveTheme}
            onPalette={source.themePalette}
            onUploadLogo={source.uploadLogo}
            onCreateTheme={async (name, look, sourceHost) => {
              const kept = await createTheme({
                name,
                palettes: look.palettes,
                face: look.face,
                corners: look.corners,
                pageTint: look.pageTint,
                logoKey: look.logo,
                sourceHost,
              });
              if (kept.status === "created") forgetLogoFailures();
              return kept;
            }}
            onPreview={stored.preview}
            onSave={(next) =>
              keepAppearance(saveAppearance, next, () => latestLook.current, stored.settle)
            }
            onClose={closeDrawer}
            previewMode={look.polarity}
            onPreviewMode={(polarity) => {
              setLook((current) => ({ ...current, polarity }));
            }}
          />
        </AppearanceRail>
      )}
      <div className="qcms-builder-preview__main">
        {editorChrome && <PreviewDraftBanner />}
        <PreviewToolbar
          frame={frame}
          onFrame={setFrame}
          size={size}
          pane={stage.size}
          look={look}
          onLook={setLook}
          inspecting={inspecting}
          onInspect={() => {
            if (inspecting) stopInspecting();
            else setInspecting(true);
          }}
          stepIndex={index + 1}
          stepTotal={Math.max(1, views.length)}
          onStep={(delta) => {
            showStep(index + delta);
          }}
          onReset={reset}
        />

        {editorChrome && (
          <PreviewInstanceCounts
            groups={groups}
            draft={shown}
            counts={counts}
            setCounts={setCounts}
          />
        )}

        <PreviewStatus
          inspecting={inspecting}
          submitted={submitted}
          announcement={announcement}
          shown={shown}
          state={state}
          heldProblem={heldProblem}
          badges={badges}
          editorChrome={editorChrome}
        />
        {editorChrome && state.status === "rejected" && (
          <PreviewRejectedPanel issues={state.issues ?? []} draft={shown} />
        )}

        <div
          className="qcms-builder-preview__stage"
          ref={stage.ref}
          data-testid="qcms-builder-preview-stage"
        >
          <div
            className="qcms-builder-device__box"
            style={boxStyle}
            data-fills={fills ? "" : undefined}
          >
            <div
              ref={frameRef}
              className="qcms-builder-device"
              style={frameStyle}
              data-testid="qcms-builder-device"
              data-device={kind}
              data-inspecting={inspecting ? "" : undefined}
              aria-label={t("builder.preview.frame")}
              role="region"
              onClickCapture={onClickCapture}
              onPointerDownCapture={holdPress}
              onPointerUpCapture={holdPress}
              onMouseDownCapture={holdPress}
              onKeyDownCapture={onKeyDownCapture}
              onMouseMove={onPointerMove}
              onMouseLeave={() => {
                setHovered(undefined);
              }}
            >
              <PreviewSurface
                theme={defaultTheme}
                classes={surfaceClasses(look, appearance)}
                tokens={surfaceTokens(look, appearance)}
                surfaceRef={surfaceRef}
              >
                <PreviewPortalChrome
                  brand={
                    appearance === null
                      ? { ...brand, formName, formLanguage }
                      : {
                          // The deployment's name stands in where the form sets none, as in the portal.
                          name: appearance.brandName ?? brand.name,
                          logoSrc: formLogoSrc(formId, appearance.logo),
                          formName,
                          formLanguage,
                        }
                  }
                  mode={mode}
                  progress={progress}
                  position={
                    step === undefined ? undefined : { current: index + 1, total: views.length }
                  }
                  steps={rail}
                  nav={nav}
                  onJump={showStep}
                >
                  {state.preview !== undefined && step !== undefined && (
                    <>
                      <PreviewErrorSummary
                        entries={validation.entries}
                        title={t(
                          validation.wholeForm
                            ? "builder.preview.validation.titleSubmit"
                            : "builder.preview.validation.title",
                        )}
                        request={validation.summaryRequest}
                        summaryRef={summaryRef}
                        onField={jumpToQuestion}
                      />
                      <div {...formLanguage}>
                        <A2UIStepRenderer
                          errors={validation.problems.errors}
                          document={documentForVisible(
                            { stepId: step.stepId, root: step.root as A2UIStepDocument["root"] },
                            state.preview.flow.visibleQuestions,
                          )}
                          values={answers}
                          onChange={handleChange}
                          specVersion={state.preview.a2uiSpecVersion}
                          messages={PREVIEW_RENDERER_MESSAGES}
                          repeat={{
                            rosters: served,
                            ...(view !== undefined ? { view } : {}),
                            visible: new Set(state.preview.flow.visibleQuestions),
                          }}
                          locale={previewLocale}
                          headingLevelOffset={1}
                          today={state.preview.today}
                        />
                      </div>
                      {!hasVisibleQuestion(
                        shown,
                        step.stepId,
                        state.preview.flow.visibleQuestions,
                        view === undefined
                          ? served
                          : { ...served, [view.groupId]: [view.instanceId] },
                      ) && <p>{t("builder.preview.emptyStep")}</p>}
                    </>
                  )}
                </PreviewPortalChrome>
              </PreviewSurface>
              {inspecting && hovered !== undefined && (
                <div
                  aria-hidden="true"
                  className="qcms-builder-device__outline qcms-builder-device__outline--hover"
                  style={{
                    left: hovered.left,
                    top: hovered.top,
                    width: hovered.width,
                    height: hovered.height,
                  }}
                />
              )}
              {badges.map((badge) => (
                <div
                  key={badge.key}
                  aria-hidden="true"
                  className="qcms-builder-device__proposed"
                  data-testid="qcms-builder-proposed-marker"
                  style={{
                    left: badge.left,
                    top: badge.top,
                    width: badge.width,
                    height: badge.height,
                  }}
                >
                  <span className="qcms-tag qcms-tag--info qcms-builder-device__proposed-tag">
                    {t("builder.held.badge")}
                  </span>
                </div>
              ))}
              {moreBelow && (
                <div
                  aria-hidden="true"
                  className="qcms-builder-device__more"
                  data-testid="qcms-builder-preview-more"
                >
                  <svg
                    viewBox="0 0 24 24"
                    width={16}
                    height={16}
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={2}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d="M6 9l6 6 6-6" />
                  </svg>
                </div>
              )}
              {selectedOutline !== undefined && (
                <div
                  aria-hidden="true"
                  className="qcms-builder-device__outline"
                  data-testid="qcms-builder-selected-outline"
                  style={{
                    left: selectedOutline.left,
                    top: selectedOutline.top,
                    width: selectedOutline.width,
                    height: selectedOutline.height,
                  }}
                />
              )}
            </div>
          </div>
        </div>
        {editorChrome && state.preview !== undefined && (
          <div className="qcms-builder-preview__notes">
            {state.preview.flow.complete && (
              <p data-testid="qcms-preview-complete">{t("forms.preview.complete")}</p>
            )}
            <p data-testid="qcms-preview-stamps">
              {t("forms.preview.stamps", {
                compilerVersion: state.preview.compilerVersion,
                a2uiSpecVersion: state.preview.a2uiSpecVersion,
              })}
            </p>
          </div>
        )}
      </div>
      <UnsavedGuard unload={unsavedLook} leave={unsavedLook} subject="appearance" />
    </div>
  );
}
