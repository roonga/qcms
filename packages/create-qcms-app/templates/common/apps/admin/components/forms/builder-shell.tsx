"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";

import { Alert, Button, Tab, TabList, TabPanel, Tabs } from "@/components/kit";
import { AssistIconButton } from "@/components/forms/assist-icon-button";
import { AssistMark } from "@/components/forms/assist-mark";
import { PaneWidthMenu } from "@/components/agent/pane-width-menu";
import { ResizeEdge } from "@/components/agent/resize-edge";
import { BuilderPreview, type BuilderPreviewSource } from "@/components/forms/builder-preview";
import { HeldProvider } from "@/components/forms/builder-held";
import { ProposedOutline } from "@/components/forms/builder-proposed-outline";
import { SelectedQuestion } from "@/components/forms/selected-question";
import { ConversationProvider, useConversation } from "@/lib/agent/conversation";
import { clearBuilderFacts } from "@/lib/agent/builder-facts-store";
import { publishHeld } from "@/lib/agent/held-store";
import { builderConversationKey } from "@/lib/agent/conversation-state";
import {
  BUILDER_PREVIEW_MIN_WIDTH,
  BUILDER_TABS_QUERY,
  PANEL_DEFAULT_WIDTH,
  PANEL_MAX_WIDTH,
  clampPanelWidth,
  panelWidthLimit,
} from "@/lib/agent/panel";
import { useAssistant } from "@/lib/agent/panel-context";
import { APPEARANCE_PANE_WIDTH } from "@/lib/forms/appearance-pane";
import { BUILDER_ACTIONS_SLOT_ID, builderPublishHref } from "@/lib/forms/build-return";
import type { StartDraftState } from "@/lib/forms/builder-state";
import type { DraftForm } from "@/lib/forms/types";
import { useIsHydrated } from "@/lib/hydrated";
import { t } from "@/lib/i18n";
import { setBuilderSubjectName } from "@/lib/shell/builder-subject";
import { NEW_FORM_BUILD_PATH, NEW_FORM_PATH, builderPath } from "@/lib/shell/modes";

import { BuilderAssistant, type BuilderEditActions } from "./builder-assistant";

type PaneKey = "assistant" | "preview";

function subscribeNarrow(listener: () => void): () => void {
  const query = window.matchMedia(BUILDER_TABS_QUERY);
  query.addEventListener("change", listener);
  return () => {
    query.removeEventListener("change", listener);
  };
}

function isNarrow(): boolean {
  return window.matchMedia(BUILDER_TABS_QUERY).matches;
}

function notNarrowOnServer(): boolean {
  return false;
}

/** What the assistant pane works on: the form, if one exists yet, and how its edits are saved. */
interface AssistantSubject {
  readonly formId: string | null;
  readonly name: string;
  readonly userId: string;
  readonly workspaceId: string;
  readonly draft: DraftForm | null;
  readonly edits: BuilderEditActions | undefined;
  /** The version shown while no draft is open; the first change asked for starts a draft from it. */
  readonly noDraftVersion?: number | undefined;
}

function subjectLabel(subject: AssistantSubject): string {
  return subject.formId === null
    ? t("builder.assistant.subjectNew")
    : t("builder.assistant.subject", { name: subject.name });
}

function AssistantPane({
  subject,
  returnFocusTo,
}: {
  readonly subject: AssistantSubject;
  readonly returnFocusTo: RefObject<HTMLElement | null>;
}) {
  return (
    <div className="qcms-builder__pane-body" data-testid="qcms-builder-assistant">
      <SelectedQuestion returnFocusTo={returnFocusTo} />
      <BuilderAssistant
        formId={subject.formId}
        userId={subject.userId}
        workspaceId={subject.workspaceId}
        draft={subject.draft}
        actions={subject.edits}
        noDraftVersion={subject.noDraftVersion}
      />
    </div>
  );
}

/**
 * The pane's header is the dock's: the mark names the assistant, the chip names the form, and only
 * the controls a permanent column can honour follow. A long form name is cut with an ellipsis,
 * whole in the markup and on hover.
 */
function AssistantPaneHead({
  subject,
  chipRef,
  paneWidth,
  onRestart,
}: {
  readonly subject: AssistantSubject;
  readonly chipRef: RefObject<HTMLSpanElement | null>;
  /** Absent in the tabbed layout, where the pane has no width of its own to choose. */
  readonly paneWidth:
    | {
        readonly width: number;
        readonly limit: number;
        readonly onResize: (next: number) => void;
      }
    | undefined;
  readonly onRestart: () => void;
}) {
  const label = subjectLabel(subject);
  return (
    <div className="qcms-assistant__header qcms-builder__pane-head">
      <h2 id="qcms-builder-assistant-heading" className="qcms-builder__pane-heading">
        <AssistMark size={24} />
      </h2>
      <span
        ref={chipRef}
        tabIndex={-1}
        className="qcms-tag qcms-builder__subject"
        title={label}
        data-testid="qcms-builder-assistant-subject"
      >
        {label}
      </span>
      <div className="qcms-assistant__controls">
        <AssistIconButton
          label={t("agent.new")}
          testId="qcms-builder-assistant-new"
          onPress={onRestart}
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
            <path d="M12 5v14M5 12h14" strokeLinecap="round" />
          </svg>
        </AssistIconButton>
        {paneWidth !== undefined && (
          <PaneWidthMenu
            menuLabel={t("builder.pane.width")}
            width={paneWidth.width}
            limit={paneWidth.limit}
            testId="qcms-builder-assistant-help"
            onResize={paneWidth.onResize}
          />
        )}
      </div>
    </div>
  );
}

/** The newest version the preview shows while no draft is open, and how to start one from it. */
interface NoDraft {
  readonly version: number;
  readonly start: () => Promise<StartDraftState>;
}

/** The draft the page starts on opening: running, refused with a reason, or done from a version. */
type AutoStart =
  | { readonly phase: "idle" }
  | { readonly phase: "starting"; readonly version: number }
  | { readonly phase: "failed"; readonly message: string }
  | { readonly phase: "started"; readonly version: number };

function NoDraftBanner({
  noDraft,
  autoStart,
}: {
  readonly noDraft: NoDraft;
  readonly autoStart: AutoStart;
}) {
  const running =
    autoStart.phase === "starting" ||
    (autoStart.phase === "started" && autoStart.version === noDraft.version);
  if (running) {
    return (
      <div className="qcms-builder__nodraft" data-testid="qcms-builder-nodraft">
        <p className="qcms-builder__nodraft-text">
          {t("builder.noDraft.starting", { version: noDraft.version })}
        </p>
      </div>
    );
  }
  return (
    <div className="qcms-builder__nodraft" data-testid="qcms-builder-nodraft">
      <p className="qcms-builder__nodraft-text">
        {t("builder.noDraft.banner", { version: noDraft.version })}
      </p>
      {autoStart.phase === "failed" && (
        <Alert variant="error">
          {t("builder.newDraft.failed", { message: autoStart.message })}
        </Alert>
      )}
      <StartDraftButton start={noDraft.start} />
    </div>
  );
}

function DraftStarted({ version }: { readonly version: number }) {
  return (
    <div className="qcms-builder__nodraft" data-testid="qcms-builder-draft-started">
      <p className="qcms-builder__nodraft-text">{t("builder.noDraft.started", { version })}</p>
    </div>
  );
}

/**
 * Opening the page with no draft open starts one from the newest version, once and after mount,
 * so a prefetch or a crawler's GET writes nothing. A draft published while the page stays open
 * is not followed by another: the next change asked for starts it.
 */
function useAutoStart(noDraft: NoDraft | undefined): AutoStart {
  const router = useRouter();
  const opening = useRef(noDraft);
  const [state, setState] = useState<AutoStart>(() =>
    noDraft === undefined ? { phase: "idle" } : { phase: "starting", version: noDraft.version },
  );
  useEffect(() => {
    const first = opening.current;
    if (first === undefined) return;
    opening.current = undefined;
    void first.start().then(
      (result) => {
        if (result.status === "started") {
          setState({ phase: "started", version: first.version });
          router.refresh();
        } else {
          setState({ phase: "failed", message: result.message });
        }
      },
      (error: unknown) => {
        setState({ phase: "failed", message: error instanceof Error ? error.message : "" });
      },
    );
  }, [router]);
  return state;
}

/** One live region for the whole start, so a screen reader hears each phase as its text changes. */
function AutoStartAnnouncement({ autoStart }: { readonly autoStart: AutoStart }) {
  let text = "";
  if (autoStart.phase === "starting") {
    text = t("builder.noDraft.starting", { version: autoStart.version });
  } else if (autoStart.phase === "started") {
    text = t("builder.noDraft.started", { version: autoStart.version });
  }
  return (
    <p className="sr-only" role="status" data-testid="qcms-builder-draft-status">
      {text}
    </p>
  );
}

function draftStatus(noDraft: NoDraft | undefined, autoStart: AutoStart): ReactNode {
  if (noDraft !== undefined) return <NoDraftBanner noDraft={noDraft} autoStart={autoStart} />;
  if (autoStart.phase === "started") return <DraftStarted version={autoStart.version} />;
  return null;
}

function PreviewPane({
  formId,
  source,
  status,
  appearanceHidden,
  onAppearanceDocked,
}: {
  readonly formId: string | null;
  readonly source: BuilderPreviewSource | undefined;
  /** The draft's status strip, which the tabbed layout shows above both tabs instead. */
  readonly status: ReactNode;
  readonly appearanceHidden: boolean;
  readonly onAppearanceDocked: (docked: boolean) => void;
}) {
  if (formId !== null && source !== undefined && source.draft !== null) {
    return (
      <div
        className="qcms-builder__pane-body qcms-builder__pane-body--preview"
        data-testid="qcms-builder-preview"
      >
        {status}
        <BuilderPreview
          formId={formId}
          draft={source.draft}
          source={source}
          onAppearanceDocked={onAppearanceDocked}
          appearanceHidden={appearanceHidden}
        />
      </div>
    );
  }
  return (
    <div className="qcms-builder__pane-body" data-testid="qcms-builder-preview">
      {status}
      <ProposedOutline
        fallback={
          formId === null ? (
            <NewFormIntro />
          ) : (
            <p className="text-sm text-(--color-text-muted)">{t("builder.preview.empty")}</p>
          )
        }
      />
      {formId === null && <NewFormBack />}
    </div>
  );
}

/** Before the form exists the preview's place says what to do, and how to start blank instead. */
function NewFormIntro() {
  return (
    <section
      className="qcms-builder__intro"
      aria-labelledby="qcms-builder-intro-heading"
      data-testid="qcms-builder-new-intro"
    >
      <h3 id="qcms-builder-intro-heading" className="qcms-builder__intro-heading">
        {t("builder.new.introHeading")}
      </h3>
      <p>{t("builder.new.intro")}</p>
    </section>
  );
}

/* Stays under a proposed outline too, so leaving for a blank form is always one press away. */
function NewFormBack() {
  return (
    <p className="qcms-builder__intro">
      <Link href={NEW_FORM_PATH} className="qcms-text-link" data-testid="qcms-builder-new-back">
        {t("builder.new.back")}
      </Link>
    </p>
  );
}

function Panes({
  subject,
  source,
  noDraft,
  autoStart,
}: {
  readonly subject: AssistantSubject;
  readonly source: BuilderPreviewSource | undefined;
  readonly noDraft: NoDraft | undefined;
  readonly autoStart: AutoStart;
}) {
  const formId = subject.formId;
  const conversation = useConversation();
  const assistant = useAssistant();
  const chip = useRef<HTMLSpanElement>(null);
  const panes = useRef<HTMLDivElement>(null);
  const narrow = useSyncExternalStore(subscribeNarrow, isNarrow, notNarrowOnServer);
  const [selected, setSelected] = useState<PaneKey>("assistant");
  const [ownWidth, setOwnWidth] = useState(PANEL_DEFAULT_WIDTH);
  const [limit, setLimit] = useState(PANEL_MAX_WIDTH);
  const [appearanceDocked, setAppearanceDocked] = useState(false);
  const [announcement, setAnnouncement] = useState("");

  // The pane's width is the dock's remembered one, so a width chosen in either holds in both.
  const width = assistant?.width ?? ownWidth;
  const remember = assistant?.resize;

  // The preview keeps its own minimum, so the pane gives way rather than squeezing it.
  const reserve = BUILDER_PREVIEW_MIN_WIDTH + (appearanceDocked ? APPEARANCE_PANE_WIDTH : 0);
  useEffect(() => {
    const element = panes.current;
    if (element === null) return undefined;
    const measure = (): void => {
      setLimit(panelWidthLimit(element.clientWidth, reserve));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => {
      watch.disconnect();
    };
  }, [narrow, reserve]);

  const shown = clampPanelWidth(width, limit);
  const style: CSSProperties & Record<"--qcms-builder-pane-w", string> = {
    "--qcms-builder-pane-w": `${String(width)}px`,
  };

  const resize = (next: number): void => {
    const clamped = clampPanelWidth(next, limit);
    if (remember === undefined) setOwnWidth(clamped);
    else remember(clamped);
  };

  const restart = (): void => {
    conversation.restart();
    publishHeld(undefined);
    setAnnouncement(t("agent.new.announce"));
  };

  const head = (withHelp: boolean) => (
    <AssistantPaneHead
      subject={subject}
      chipRef={chip}
      paneWidth={withHelp ? { width: shown, limit, onResize: resize } : undefined}
      onRestart={restart}
    />
  );
  const live = (
    <p className="sr-only" aria-live="polite" data-testid="qcms-builder-pane-announce">
      {announcement}
    </p>
  );
  const status = draftStatus(noDraft, autoStart);
  const preview = (
    <PreviewPane
      formId={formId}
      source={source}
      status={narrow ? null : status}
      appearanceHidden={noDraft !== undefined}
      onAppearanceDocked={setAppearanceDocked}
    />
  );

  const held = (body: ReactNode): ReactNode =>
    formId === null ? (
      body
    ) : (
      <HeldProvider
        formId={formId}
        userId={subject.userId}
        draft={subject.draft}
        card={subject.edits?.card}
        builderPath={builderPath(formId)}
        publishHref={builderPublishHref(formId)}
        onShowAssistant={() => {
          setSelected("assistant");
        }}
      >
        {body}
      </HeldProvider>
    );

  if (narrow) {
    return held(
      <>
        {status}
        <Tabs
          className="qcms-builder__tabs"
          selectedKey={selected}
          onSelectionChange={(key) => {
            setSelected(key === "preview" ? "preview" : "assistant");
          }}
        >
          <TabList aria-label={t("builder.panes")} className="qcms-phasetabs qcms-builder__tablist">
            <Tab id="assistant" className="qcms-phasetab">
              {t("builder.pane.assistant")}
            </Tab>
            <Tab id="preview" className="qcms-phasetab">
              {t("builder.pane.preview")}
            </Tab>
          </TabList>
          <TabPanel id="assistant" className="qcms-builder__tabpanel">
            {head(false)}
            <AssistantPane subject={subject} returnFocusTo={chip} />
            {live}
          </TabPanel>
          <TabPanel id="preview" className="qcms-builder__tabpanel qcms-builder__tabpanel--preview">
            {preview}
          </TabPanel>
        </Tabs>
      </>,
    );
  }

  return held(
    <div ref={panes} className="qcms-builder__panes" style={style} data-testid="qcms-builder-panes">
      <section
        className="qcms-builder__pane qcms-builder__pane--preview"
        aria-labelledby="qcms-builder-preview-heading"
      >
        <h2 id="qcms-builder-preview-heading" className="sr-only">
          {t("builder.pane.preview")}
        </h2>
        {preview}
      </section>
      <section
        className="qcms-builder__pane qcms-builder__pane--assistant"
        aria-labelledby="qcms-builder-assistant-heading"
      >
        <ResizeEdge
          side="start"
          width={shown}
          limit={limit}
          className="qcms-builder__pane-edge"
          testId="qcms-builder-pane-edge"
          onResize={resize}
        />
        {head(true)}
        <AssistantPane subject={subject} returnFocusTo={chip} />
        {live}
      </section>
    </div>,
  );
}

function StartDraft({ start }: { readonly start: () => Promise<StartDraftState> }) {
  return (
    <section
      className="qcms-builder__start"
      aria-labelledby="qcms-builder-start-heading"
      data-testid="qcms-builder-start-draft"
    >
      <h2 id="qcms-builder-start-heading" className="text-base font-semibold">
        {t("builder.newDraft.heading")}
      </h2>
      <p>{t("builder.newDraft.body")}</p>
      <StartDraftButton start={start} />
    </section>
  );
}

function StartDraftButton({ start }: { readonly start: () => Promise<StartDraftState> }) {
  const router = useRouter();
  const hydrated = useIsHydrated();
  const [isPending, startTransition] = useTransition();
  const [failed, setFailed] = useState<string>();
  return (
    <>
      {failed !== undefined && (
        <Alert variant="error">{t("builder.newDraft.failed", { message: failed })}</Alert>
      )}
      <div>
        <Button
          variant="primary"
          size="md"
          isDisabled={!hydrated || isPending}
          onPress={() => {
            setFailed(undefined);
            startTransition(async () => {
              try {
                const result = await start();
                if (result.status === "error") {
                  setFailed(result.message);
                  return;
                }
                router.refresh();
              } catch {
                setFailed("");
              }
            });
          }}
        >
          {isPending ? t("builder.newDraft.starting") : t("builder.newDraft.start")}
        </Button>
      </div>
    </>
  );
}

/**
 * An act that is not open yet stays focusable and says why, on hover and to assistive tech,
 * rather than in a sentence beside it that reads as a status line.
 */
function Unavailable({
  label,
  reason,
  reasonId,
  primary = false,
  children,
}: {
  readonly label: string;
  readonly reason: string;
  readonly reasonId: string;
  readonly primary?: boolean;
  readonly children?: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-disabled="true"
      aria-describedby={reasonId}
      aria-label={label}
      title={reason}
      className={`qcms-button-link ${primary ? "" : "qcms-button-link--secondary "}qcms-builder__unavailable`}
    >
      {children ?? label}
    </button>
  );
}

const PUBLISH_REASON_ID = "qcms-builder-publish-reason";

function Actions({
  formId,
  canPublish,
}: {
  readonly formId: string;
  readonly canPublish: boolean;
}) {
  const publishReason = t("forms.workflow.noPublishPermission");
  return (
    <div className="qcms-builder__actions" data-testid="qcms-builder-actions">
      {canPublish ? (
        <Link
          className="qcms-button-link"
          href={builderPublishHref(formId)}
          data-testid="qcms-builder-publish"
        >
          {t("forms.versions.publishEntry")}
        </Link>
      ) : (
        <>
          <Unavailable
            label={t("forms.versions.publishEntry")}
            reason={publishReason}
            reasonId={PUBLISH_REASON_ID}
            primary
          />
          <span
            id={PUBLISH_REASON_ID}
            className="sr-only"
            data-testid="qcms-builder-publish-reason"
          >
            {publishReason}
          </span>
        </>
      )}
    </div>
  );
}

/** The build screen draws its actions in the top bar, in the slot the shell leaves for them. */
function TopBarActions({ children }: { readonly children: ReactNode }) {
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [looked, setLooked] = useState(false);
  const find = useCallback(() => {
    setSlot(document.getElementById(BUILDER_ACTIONS_SLOT_ID));
    setLooked(true);
  }, []);
  useEffect(find, [find]);
  if (!looked) return null;
  if (slot === null) return <div className="qcms-builder__heading">{children}</div>;
  return createPortal(children, slot);
}

/** The builder's frame: its actions in the top bar, then the preview beside the assistant pane. */
export function BuilderShell({
  formId,
  name,
  userId,
  workspaceId,
  canPublish,
  preview,
  startDraft,
  shownVersion,
  draft = null,
  edits,
}: {
  readonly formId: string | null;
  readonly name: string;
  readonly userId: string;
  readonly workspaceId: string;
  readonly canPublish: boolean;
  /** The draft the preview renders; absent until the form exists. */
  readonly preview?: BuilderPreviewSource;
  /** Present when the form has no open draft, which has to be started before the builder edits it. */
  readonly startDraft?: () => Promise<StartDraftState>;
  /** With `startDraft`, the newest version: the builder shows it and the conversation stays. */
  readonly shownVersion?: number | undefined;
  /** The open draft, which names the form on a card. */
  readonly draft?: DraftForm | null;
  /** Present for an existing form: the builder's edits and their Undo save through these. */
  readonly edits?: BuilderEditActions;
}): ReactNode {
  useEffect(() => {
    setBuilderSubjectName(name);
    return () => {
      setBuilderSubjectName("");
      clearBuilderFacts();
    };
  }, [name]);

  const noDraft =
    startDraft === undefined || shownVersion === undefined
      ? undefined
      : { version: shownVersion, start: startDraft };
  const autoStart = useAutoStart(noDraft);

  return (
    <div className="qcms-builder" data-testid="qcms-builder" data-form-id={formId ?? ""}>
      <h1 className="sr-only">{t("builder.heading", { name })}</h1>
      <AutoStartAnnouncement autoStart={autoStart} />
      {formId !== null && (
        <TopBarActions>
          <Actions formId={formId} canPublish={canPublish} />
        </TopBarActions>
      )}
      {startDraft === undefined || noDraft !== undefined ? (
        <ConversationProvider
          pathname={formId === null ? NEW_FORM_BUILD_PATH : builderPath(formId)}
          userId={userId}
          storageKey={builderConversationKey(userId, workspaceId, formId)}
        >
          <Panes
            subject={{
              formId,
              name,
              userId,
              workspaceId,
              draft,
              edits,
              noDraftVersion: noDraft?.version,
            }}
            source={preview}
            noDraft={noDraft}
            autoStart={autoStart}
          />
        </ConversationProvider>
      ) : (
        <StartDraft start={startDraft} />
      )}
    </div>
  );
}
