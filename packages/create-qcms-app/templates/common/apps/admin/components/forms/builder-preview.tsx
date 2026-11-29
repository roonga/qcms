"use client";

import type { Appearance } from "@roonga/qcms-core";
import { A2UIStepRenderer, documentForVisible, type A2UIStepDocument } from "@roonga/qcms-ui";
import { instanceIdOfField } from "@roonga/qcms-ui/repeat-node";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
} from "react";

import { Alert, Button, Select } from "@/components/kit";
import { AppearanceDrawer, type FaceChoice } from "@/components/forms/appearance-drawer";
import { usePreviewLocale } from "@/components/locale-context";
import { PreviewSurface } from "@/components/preview-theme-island";
import {
  PreviewPortalChrome,
  type PreviewBrand,
  type PreviewProgressMode,
  type PreviewRailQuestion,
} from "@/components/forms/preview-portal-chrome";
import type { NewWorkspaceTheme, ThemeOption } from "@/lib/forms/appearance-edit";
import { useSeededAppearance } from "@/lib/forms/appearance-seed";
import type {
  CreateThemeState,
  DeriveThemeState,
  SaveAppearanceState,
} from "@/lib/forms/builder-state";
import { useHeldHandOff } from "@/lib/agent/waiting";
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
import { QUESTION_ATTRIBUTE, measureStep } from "@/lib/forms/layout-collector";
import {
  INITIAL_LOOK,
  surfaceClasses,
  surfaceTokens,
  type PreviewLook,
} from "@/lib/forms/preview-appearance";
import {
  DEVICE_PRESETS,
  INITIAL_FRAME,
  RESPONSIVE_DEVICE,
  ZOOM_CHOICES,
  canRotate,
  deviceKind,
  frameSize,
  parseDevice,
  parseZoom,
  zoomPercent,
  type FrameState,
  type Size,
} from "@/lib/forms/preview-devices";
import { messageForIssue } from "@/lib/forms/issues";
import { questionLabelInStep } from "@/lib/forms/preview-labels";
import { previewRail } from "@/lib/forms/preview-rail";
import {
  previewInstanceLabel,
  previewViewNarrowing,
  previewViews,
} from "@/lib/forms/preview-views";
import type { DraftForm } from "@/lib/forms/types";
import { t, type MessageKey } from "@/lib/i18n/en";
import type { PreviewTheme } from "@/lib/preview-theme";

import {
  hasVisibleQuestion,
  rosterRecord,
  useDraftPreview,
  type DraftPreviewAction,
} from "./draft-preview";

const FALLBACK_PANE: Size = { width: 1024, height: 768 };

interface Outline {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

interface ProposedBadge extends Outline {
  readonly key: string;
  readonly label: string;
}

function outlineOf(wrapper: Element, frame: HTMLElement, scale: number): Outline | undefined {
  const origin = frame.getBoundingClientRect();
  const rects = Array.from(wrapper.children)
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

function railQuestions(surface: HTMLElement): PreviewRailQuestion[] {
  const seen = new Set<string>();
  const questions: PreviewRailQuestion[] = [];
  for (const wrapper of surface.querySelectorAll(`[${QUESTION_ATTRIBUTE}]`)) {
    const questionId = wrapper.getAttribute(QUESTION_ATTRIBUTE) ?? "";
    const key = wrapper.getAttribute("data-qcms-field") ?? questionId;
    if (seen.has(questionId)) continue;
    seen.add(questionId);
    questions.push({ key, label: labelOf(wrapper) });
  }
  return questions;
}

function sameQuestions(
  a: readonly PreviewRailQuestion[],
  b: readonly PreviewRailQuestion[],
): boolean {
  return (
    a.length === b.length &&
    a.every((entry, at) => entry.key === b[at]?.key && entry.label === b[at]?.label)
  );
}

function useStageSize(): { readonly ref: (node: HTMLDivElement | null) => void; size: Size } {
  const [size, setSize] = useState<Size>(FALLBACK_PANE);
  const observer = useRef<ResizeObserver | undefined>(undefined);
  const ref = useCallback((node: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (node === null) return;
    const read = (): void => {
      setSize({ width: node.clientWidth, height: node.clientHeight });
    };
    read();
    observer.current = new ResizeObserver(read);
    observer.current.observe(node);
  }, []);
  return { ref, size };
}

function PressedButton({
  pressed,
  onPress,
  isDisabled = false,
  buttonRef,
  children,
}: {
  readonly pressed?: boolean;
  readonly onPress: () => void;
  readonly isDisabled?: boolean;
  readonly buttonRef?: RefObject<HTMLButtonElement | null>;
  readonly children: ReactNode;
}) {
  return (
    <button
      type="button"
      ref={buttonRef}
      className="qcms-railtoggle qcms-builder-preview__toggle"
      aria-pressed={pressed}
      disabled={isDisabled}
      onClick={onPress}
    >
      {children}
    </button>
  );
}

function deviceLabel(key: string): string {
  if (key === RESPONSIVE_DEVICE) return t("builder.preview.device.responsive");
  const preset = DEVICE_PRESETS.find((candidate) => candidate.key === key);
  if (preset === undefined) return key;
  return t("builder.preview.device.preset", {
    name: t(`builder.preview.device.${key}` as MessageKey),
    width: preset.width,
    height: preset.height,
  });
}

export interface BuilderPreviewSource {
  readonly draft: DraftForm | null;
  readonly preview: DraftPreviewAction;
  /** The deployment's respondent theme, which a draft with no appearance previews in. */
  readonly defaultTheme: PreviewTheme;
  readonly appearance: Appearance | null;
  /** The deployment's portal brand. A draft with an appearance shows no deployment logo, as the portal does; its own logo is not available to the admin. */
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
export function BuilderPreview({
  formId,
  draft,
  source,
}: {
  readonly formId: string;
  readonly draft: DraftForm;
  readonly source: BuilderPreviewSource;
}) {
  const { preview, defaultTheme, brand, themes, faces, appearanceLocked, saveAppearance } = source;
  const { createTheme } = source;
  const previewLocale = usePreviewLocale();
  const held = useHeldSnapshot();
  const { shown, previewAction, heldProblem, proposed } = useHeldOverlay(draft, held, preview);
  const { answers, state, handleChange, clearAnswers } = useDraftPreview(shown, previewAction);
  /* The drawer's changes render here before they are saved, which is what makes the preview
     live, and the stored draft re-seeds it when a turn's own edit or its Undo changes it. */
  const stored = useSeededAppearance(source.appearance);
  const appearance = stored.appearance;
  const [drawerOpen, setDrawerOpen] = useState(false);
  const appearanceToggle = useRef<HTMLButtonElement>(null);
  const [frame, setFrame] = useState<FrameState>(INITIAL_FRAME);
  const [look, setLook] = useState<PreviewLook>(INITIAL_LOOK);
  const [inspecting, setInspecting] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [hovered, setHovered] = useState<Outline>();
  const [selectedOutline, setSelectedOutline] = useState<Outline>();
  const [badges, setBadges] = useState<readonly ProposedBadge[]>([]);
  const [announcement, setAnnounced] = useState({ text: "", count: 0 });
  // A new node per announcement, so a repeat of the same words is still a change the region reads.
  const setAnnouncement = useCallback((text: string) => {
    setAnnounced((previous) => ({ text, count: previous.count + 1 }));
  }, []);
  const stage = useStageSize();
  const frameRef = useRef<HTMLDivElement>(null);
  const surfaceRef = useRef<HTMLDivElement>(null);
  const facts = useBuilderFacts();
  /* A confirmed `theme.derive` card hands its address to this drawer and nowhere else: the
     model never saw it, and the drawer opens so the person watches the fetch it asked for. The
     colours it answers are held as the builder's own fact, never read off the website. */
  const deriveTheme = useCallback(
    async (url: string) => {
      const state = await source.deriveTheme(url);
      if (state.status !== "derived") return state;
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
      return state;
    },
    [formId, source],
  );

  const [deriveHandOff, deriveTaken] = useHeldHandOff("appearance.derive");
  const [saveHandOff, saveTaken] = useHeldHandOff("appearance.themeSave");

  const handedOffAddress = useMemo(() => {
    const url = deriveHandOff?.fields["url"];
    if (deriveHandOff === undefined || url === undefined) return undefined;
    return { url, nonce: deriveHandOff.nonce };
  }, [deriveHandOff]);

  const handedOffThemeName = useMemo(() => {
    const name = saveHandOff?.fields["name"];
    if (saveHandOff === undefined || name === undefined) return undefined;
    return { name, nonce: saveHandOff.nonce };
  }, [saveHandOff]);

  /* The API withholds the derive kind while its flag is off, so no hand-off can arrive without
     a website row. If one does, the drawer still opens and the row takes the address without
     fetching, rather than the step starting and the screen saying nothing. */
  useEffect(() => {
    if (deriveHandOff !== undefined) setDrawerOpen(true);
  }, [deriveHandOff]);

  useEffect(() => {
    if (saveHandOff !== undefined) setDrawerOpen(true);
  }, [saveHandOff]);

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
  const rail = useMemo(() => previewRail(shown, views, index), [shown, views, index]);
  const mode: PreviewProgressMode = appearance?.progress ?? "top-indicator";
  const progress =
    step === undefined ? undefined : progressText(index + 1, views.length, instanceLabel);
  const [questions, setQuestions] = useState<readonly PreviewRailQuestion[]>([]);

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

  const selected = facts.selection;

  useLayoutEffect(() => {
    const frameNode = frameRef.current;
    if (frameNode === null || selected === undefined) {
      setSelectedOutline(undefined);
      return;
    }
    const wrapper = Array.from(frameNode.querySelectorAll(`[${QUESTION_ATTRIBUTE}]`)).find(
      (candidate) =>
        candidate.getAttribute(QUESTION_ATTRIBUTE) === selected.questionId &&
        instanceIdOfField(candidate.getAttribute("data-qcms-field") ?? "") === selected.instanceId,
    );
    setSelectedOutline(wrapper === undefined ? undefined : outlineOf(wrapper, frameNode, scale));
  }, [selected, scale, size.width, size.height, state.preview, index, look, scrolled]);

  /* Drawn over the field's own wrapper rather than into the compiled document, so the preview
     renders exactly what publish would and the marker is the admin's alone. */
  useLayoutEffect(() => {
    const frameNode = frameRef.current;
    if (frameNode === null || proposed.size === 0) {
      setBadges([]);
      return;
    }
    const next: ProposedBadge[] = [];
    for (const wrapper of frameNode.querySelectorAll(`[${QUESTION_ATTRIBUTE}]`)) {
      const questionId = wrapper.getAttribute(QUESTION_ATTRIBUTE) ?? "";
      if (!proposed.has(questionId)) continue;
      const outline = outlineOf(wrapper, frameNode, scale);
      if (outline === undefined) continue;
      const key = wrapper.getAttribute("data-qcms-field") ?? questionId;
      next.push({ ...outline, key, label: labelOf(wrapper) });
    }
    setBadges(next);
  }, [proposed, scale, size.width, size.height, state.preview, index, look, scrolled, answers]);

  useEffect(() => {
    const surface = surfaceRef.current;
    if (surface === null || step === undefined) {
      publishLayout(undefined);
      return undefined;
    }
    const handle = requestAnimationFrame(() => {
      const shown = railQuestions(surface);
      setQuestions((current) => (sameQuestions(current, shown) ? current : shown));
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

  const reset = (): void => {
    clearAnswers();
    setStepIndex(0);
  };

  /* At its own scale the responsive frame IS the stage, so CSS fills it rather than a
     measured size: a size read off the stage's client box adds a scrollbar, the scrollbar
     shrinks the next measurement, and the frame chases it every animation frame. */
  const fills = frame.device === RESPONSIVE_DEVICE && percent === 100;
  const frameStyle: CSSProperties = fills
    ? {}
    : {
        inlineSize: `${String(size.width)}px`,
        blockSize: `${String(size.height)}px`,
        transform: scale === 1 ? undefined : `scale(${String(scale)})`,
      };
  const boxStyle: CSSProperties = fills
    ? {}
    : {
        inlineSize: `${String(Math.floor(size.width * scale))}px`,
        blockSize: `${String(Math.floor(size.height * scale))}px`,
      };

  return (
    <div
      className="qcms-builder-preview"
      data-testid="qcms-builder-preview-pane"
      data-qcms-layout-fact={facts.layout === undefined ? "" : JSON.stringify(facts.layout)}
    >
      <div
        className="qcms-builder-preview__toolbar"
        role="group"
        aria-label={t("builder.preview.controls")}
      >
        <div className="qcms-builder-preview__select">
          <Select
            label={t("builder.preview.device")}
            value={frame.device}
            items={[RESPONSIVE_DEVICE, ...DEVICE_PRESETS.map((preset) => preset.key)].map(
              (key) => ({ label: deviceLabel(key), value: key }),
            )}
            onChange={(next) => {
              setFrame((current) => ({ ...current, device: parseDevice(next), rotated: false }));
            }}
          />
        </div>
        <p className="qcms-builder-preview__size" data-testid="qcms-builder-preview-size">
          {t("builder.preview.size", { width: size.width, height: size.height })}
        </p>
        <PressedButton
          isDisabled={!canRotate(frame)}
          onPress={() => {
            setFrame((current) => ({ ...current, rotated: !current.rotated }));
          }}
        >
          {t("builder.preview.rotate")}
        </PressedButton>
        <div className="qcms-builder-preview__select">
          <Select
            label={t("builder.preview.zoom")}
            value={frame.zoom}
            items={ZOOM_CHOICES.map((choice) => ({
              label:
                choice === "fit"
                  ? t("builder.preview.zoom.fit", {
                      percent: zoomPercent({ ...frame, zoom: "fit" }, size, stage.size),
                    })
                  : t("builder.preview.zoom.percent", { percent: choice }),
              value: choice,
            }))}
            onChange={(next) => {
              setFrame((current) => ({ ...current, zoom: parseZoom(next) }));
            }}
          />
        </div>
        <div
          className="qcms-builder-preview__group"
          role="group"
          aria-label={t("builder.preview.polarity")}
        >
          <PressedButton
            pressed={look.polarity === "light"}
            onPress={() => {
              setLook((current) => ({ ...current, polarity: "light" }));
            }}
          >
            {t("builder.preview.light")}
          </PressedButton>
          <PressedButton
            pressed={look.polarity === "dark"}
            onPress={() => {
              setLook((current) => ({ ...current, polarity: "dark" }));
            }}
          >
            {t("builder.preview.dark")}
          </PressedButton>
          <PressedButton
            pressed={look.highContrast}
            onPress={() => {
              setLook((current) => ({ ...current, highContrast: !current.highContrast }));
            }}
          >
            {t("builder.preview.highContrast")}
          </PressedButton>
        </div>
        <PressedButton
          pressed={drawerOpen}
          buttonRef={appearanceToggle}
          onPress={() => {
            setDrawerOpen((current) => !current);
          }}
        >
          {t("appearance.drawer.open")}
        </PressedButton>
        <PressedButton
          pressed={inspecting}
          onPress={() => {
            setInspecting((current) => !current);
            setHovered(undefined);
          }}
        >
          {t("builder.preview.inspect")}
        </PressedButton>
        <div className="qcms-builder-preview__steps">
          <p data-testid="qcms-builder-preview-step">
            {t("builder.preview.stepOf", { index: index + 1, total: Math.max(1, views.length) })}
          </p>
          <Button
            variant="ghost"
            size="sm"
            isDisabled={index === 0}
            onPress={() => {
              setStepIndex(index - 1);
            }}
          >
            {t("builder.preview.previous")}
          </Button>
          <Button
            variant="ghost"
            size="sm"
            isDisabled={index >= views.length - 1}
            onPress={() => {
              setStepIndex(index + 1);
            }}
          >
            {t("builder.preview.next")}
          </Button>
        </div>
        <Button variant="ghost" size="sm" onPress={reset}>
          {t("builder.preview.reset")}
        </Button>
      </div>

      <div aria-live="polite" className="qcms-builder-preview__status">
        {inspecting && <p>{t("builder.preview.inspectHint")}</p>}
        {announcement.text !== "" && (
          <p key={announcement.count} className="sr-only">
            {announcement.text}
          </p>
        )}
        {state.status === "loading" && <p>{t("builder.preview.loading")}</p>}
        {heldProblem !== undefined && (
          <p data-testid="qcms-builder-held-preview-failed">
            {t("builder.held.previewFailed", { message: heldProblem })}
          </p>
        )}
        {badges.length > 0 && (
          <p className="sr-only">
            {t("builder.held.onStep", { labels: badges.map((badge) => badge.label).join(", ") })}
          </p>
        )}
        {state.status === "rejected" && (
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

      <div className="qcms-builder-preview__canvas">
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
                  brand={appearance === null ? brand : { name: brand.name, logoSrc: undefined }}
                  mode={mode}
                  progress={progress}
                  steps={rail}
                  questions={questions}
                  onJump={setStepIndex}
                  onQuestion={focusQuestion}
                >
                  {state.preview !== undefined && step !== undefined && (
                    <>
                      <A2UIStepRenderer
                        document={documentForVisible(
                          { stepId: step.stepId, root: step.root as A2UIStepDocument["root"] },
                          state.preview.flow.visibleQuestions,
                        )}
                        values={answers}
                        onChange={handleChange}
                        specVersion={state.preview.a2uiSpecVersion}
                        repeat={{
                          rosters: served,
                          ...(view !== undefined ? { view } : {}),
                          visible: new Set(state.preview.flow.visibleQuestions),
                        }}
                        locale={previewLocale}
                        headingLevelOffset={1}
                      />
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
        {drawerOpen && (
          <AppearanceDrawer
            appearance={appearance}
            themes={themes}
            faces={faces}
            locked={appearanceLocked}
            deriveEnabled={source.deriveEnabled}
            handedOffAddress={handedOffAddress}
            handedOffThemeName={handedOffThemeName}
            onAddressTaken={deriveTaken}
            onThemeNameTaken={saveTaken}
            onDeriveDropped={() => {
              publishDerivedTheme(undefined);
            }}
            onDerive={deriveTheme}
            onCreateTheme={(name, look, sourceHost) =>
              createTheme({
                name,
                palettes: look.palettes,
                face: look.face,
                corners: look.corners,
                pageTint: look.pageTint,
                logoKey: look.logo,
                sourceHost,
              })
            }
            onPreview={stored.preview}
            onSave={async (next) => {
              const saved = await saveAppearance(next);
              if (saved.status === "saved") {
                stored.settle();
                setAnnouncement(t("appearance.saved"));
              }
              return saved;
            }}
            onClose={() => {
              setDrawerOpen(false);
              appearanceToggle.current?.focus();
            }}
          />
        )}
      </div>
    </div>
  );
}
