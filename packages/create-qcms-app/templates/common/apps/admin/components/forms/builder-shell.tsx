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
import { useProposedForm } from "@/lib/agent/proposed-form-store";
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

const SHEET_FOCUS_QUERY = "(width >= 40rem)";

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

/** An existing form's subject: everything but the sheet before creation works on one. */
type FormSubject = AssistantSubject & { readonly formId: string };

function subjectLabel(subject: FormSubject): string {
  return t("builder.assistant.subject", { name: subject.name });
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
  readonly subject: FormSubject;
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

/** A new conversation also drops whatever the old one held for confirmation. */
function restartConversation(conversation: ReturnType<typeof useConversation>): void {
  conversation.restart();
  publishHeld(undefined);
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
  readonly formId: string;
  readonly source: BuilderPreviewSource | undefined;
  /** The draft's status strip, which the tabbed layout shows above both tabs instead. */
  readonly status: ReactNode;
  readonly appearanceHidden: boolean;
  readonly onAppearanceDocked: (docked: boolean) => void;
}) {
  if (source !== undefined && source.draft !== null) {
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
        fallback={<p className="text-sm text-(--color-text-muted)">{t("builder.preview.empty")}</p>}
      />
    </div>
  );
}

function Panes({
  subject,
  source,
  noDraft,
  autoStart,
}: {
  readonly subject: FormSubject;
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
    restartConversation(conversation);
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

  const held = (body: ReactNode): ReactNode => (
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

/**
 * Before the form exists there is nothing to preview or publish, so the conversation stands alone
 * in the middle of the screen, drawn as a sheet. It is a page rather than a modal: there is
 * nothing behind it to keep focus away from, and its way out is a link.
 */
function NewFormSheet({ subject }: { readonly subject: AssistantSubject }) {
  const conversation = useConversation();
  const sheet = useRef<HTMLElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const [announcement, setAnnouncement] = useState("");
  // Opening the sheet is asking to type, so the composer takes focus, except on a phone,
  // where focus would raise the keyboard over the sheet before it has been read.
  useEffect(() => {
    if (!window.matchMedia(SHEET_FOCUS_QUERY).matches) return;
    sheet.current?.querySelector("textarea")?.focus();
  }, []);
  const restart = (): void => {
    restartConversation(conversation);
    setAnnouncement(t("agent.new.announce"));
  };
  return (
    <div className="qcms-builder__stage">
      <section
        ref={sheet}
        className="qcms-builder__sheet"
        aria-labelledby="qcms-builder-assistant-heading"
        data-testid="qcms-builder-new-sheet"
      >
        <div className="qcms-assistant__header qcms-builder__pane-head">
          <h2
            ref={heading}
            id="qcms-builder-assistant-heading"
            tabIndex={-1}
            className="qcms-builder__sheet-title"
          >
            <AssistMark size={24} decorative />
            <span>{t("builder.new.title")}</span>
          </h2>
          <div className="qcms-assistant__controls">
            <AssistIconButton
              label={t("agent.new")}
              testId="qcms-builder-assistant-new"
              onPress={restart}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 5v14M5 12h14" strokeLinecap="round" />
              </svg>
            </AssistIconButton>
            <span className="qcms-assist-iconbtn">
              <Link
                href={NEW_FORM_PATH}
                className="qcms-assist-iconbtn__button"
                aria-label={t("builder.new.close")}
                title={t("builder.new.close")}
                data-testid="qcms-builder-new-close"
              >
                <span aria-hidden="true" className="qcms-assist-iconbtn__icon">
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <path d="m6 6 12 12M18 6 6 18" strokeLinecap="round" />
                  </svg>
                </span>
              </Link>
            </span>
          </div>
        </div>
        <ProposedOutlineDisclosure />
        <AssistantPane subject={subject} returnFocusTo={heading} />
        <p className="sr-only" aria-live="polite" data-testid="qcms-builder-pane-announce">
          {announcement}
        </p>
      </section>
    </div>
  );
}

/* The outline a pending create card proposes, folded away so the conversation keeps the room. */
function ProposedOutlineDisclosure() {
  if (useProposedForm() === undefined) return null;
  return (
    <details className="qcms-builder__sheet-outline" data-testid="qcms-builder-new-outline">
      <summary>{t("builder.new.outline")}</summary>
      <ProposedOutline />
    </details>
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

/** An existing form's builder: its panes, or Start a new draft while it has no draft open. */
function FormBody({
  subject,
  preview,
  startDraft,
  noDraft,
  autoStart,
}: {
  readonly subject: FormSubject;
  readonly preview: BuilderPreviewSource | undefined;
  readonly startDraft: (() => Promise<StartDraftState>) | undefined;
  readonly noDraft: NoDraft | undefined;
  readonly autoStart: AutoStart;
}) {
  if (startDraft !== undefined && noDraft === undefined) return <StartDraft start={startDraft} />;
  return (
    <ConversationProvider
      pathname={builderPath(subject.formId)}
      userId={subject.userId}
      storageKey={builderConversationKey(subject.userId, subject.workspaceId, subject.formId)}
    >
      <Panes
        subject={{ ...subject, noDraftVersion: noDraft?.version }}
        source={preview}
        noDraft={noDraft}
        autoStart={autoStart}
      />
    </ConversationProvider>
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
      {formId === null ? (
        <ConversationProvider
          pathname={NEW_FORM_BUILD_PATH}
          userId={userId}
          storageKey={builderConversationKey(userId, workspaceId, null)}
        >
          <NewFormSheet
            subject={{ formId, name, userId, workspaceId, draft: null, edits: undefined }}
          />
        </ConversationProvider>
      ) : (
        <FormBody
          subject={{ formId, name, userId, workspaceId, draft, edits }}
          preview={preview}
          startDraft={startDraft}
          noDraft={noDraft}
          autoStart={autoStart}
        />
      )}
    </div>
  );
}
