"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from "react";

import { Alert, Button, Tab, TabList, TabPanel, Tabs } from "@/components/kit";
import { AssistIconButton } from "@/components/forms/assist-icon-button";
import { AssistMark } from "@/components/forms/assist-mark";
import { PaneWidthMenu } from "@/components/agent/pane-width-menu";
import { ResizeEdge } from "@/components/agent/resize-edge";
import { BuilderPreview, type BuilderPreviewSource } from "@/components/forms/builder-preview";
import { HeldProvider } from "@/components/forms/builder-held";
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
import { builderPublishHref, editByHandHref, openPreviewHref } from "@/lib/forms/build-return";
import type { StartDraftState } from "@/lib/forms/builder-state";
import type { DraftForm } from "@/lib/forms/types";
import { useIsHydrated } from "@/lib/hydrated";
import { t } from "@/lib/i18n/en";
import { setBuilderSubjectName } from "@/lib/shell/builder-subject";
import { NEW_FORM_BUILD_PATH, builderPath } from "@/lib/shell/modes";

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
      />
    </div>
  );
}

/**
 * The pane's header, in the AssistantPanel's anatomy: the mark names the assistant in place of a
 * title word, the chip names the form, and only the controls a permanent column can honour follow.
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
  return (
    <div className="qcms-builder__pane-head">
      <h2 id="qcms-builder-assistant-heading" className="qcms-builder__pane-heading">
        <AssistMark size={24} />
      </h2>
      <span
        ref={chipRef}
        tabIndex={-1}
        className="qcms-tag"
        data-testid="qcms-builder-assistant-subject"
      >
        {subjectLabel(subject)}
      </span>
      <div className="qcms-builder__pane-tools">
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

function PreviewPane({
  formId,
  source,
}: {
  readonly formId: string | null;
  readonly source: BuilderPreviewSource | undefined;
}) {
  if (formId !== null && source !== undefined && source.draft !== null) {
    return (
      <div
        className="qcms-builder__pane-body qcms-builder__pane-body--preview"
        data-testid="qcms-builder-preview"
      >
        <BuilderPreview formId={formId} draft={source.draft} source={source} />
      </div>
    );
  }
  return (
    <div className="qcms-builder__pane-body" data-testid="qcms-builder-preview">
      <p className="text-sm text-(--color-text-muted)">
        {formId === null ? t("builder.preview.newForm") : t("builder.preview.empty")}
      </p>
    </div>
  );
}

function Panes({
  subject,
  source,
}: {
  readonly subject: AssistantSubject;
  readonly source: BuilderPreviewSource | undefined;
}) {
  const formId = subject.formId;
  const conversation = useConversation();
  const chip = useRef<HTMLSpanElement>(null);
  const panes = useRef<HTMLDivElement>(null);
  const narrow = useSyncExternalStore(subscribeNarrow, isNarrow, notNarrowOnServer);
  const [selected, setSelected] = useState<PaneKey>("assistant");
  const [width, setWidth] = useState(PANEL_DEFAULT_WIDTH);
  const [limit, setLimit] = useState(PANEL_MAX_WIDTH);
  const [announcement, setAnnouncement] = useState("");

  // The preview keeps its own minimum, so the pane gives way rather than squeezing it.
  useEffect(() => {
    const element = panes.current;
    if (element === null) return undefined;
    const measure = (): void => {
      setLimit(panelWidthLimit(element.clientWidth, BUILDER_PREVIEW_MIN_WIDTH));
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => {
      watch.disconnect();
    };
  }, [narrow]);

  const shown = clampPanelWidth(width, limit);
  const style: CSSProperties & Record<"--qcms-builder-pane-w", string> = {
    "--qcms-builder-pane-w": `${String(shown)}px`,
  };

  const resize = (next: number): void => {
    setWidth(clampPanelWidth(next, limit));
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
          <PreviewPane formId={formId} source={source} />
        </TabPanel>
      </Tabs>,
    );
  }

  return held(
    <div
      ref={panes}
      className="qcms-builder__panes"
      style={style}
      data-testid="qcms-builder-panes"
    >
      <section
        className="qcms-builder__pane qcms-builder__pane--assistant"
        aria-labelledby="qcms-builder-assistant-heading"
      >
        {head(true)}
        <AssistantPane subject={subject} returnFocusTo={chip} />
        {live}
        <ResizeEdge
          side="end"
          width={shown}
          limit={limit}
          className="qcms-builder__pane-edge"
          testId="qcms-builder-pane-edge"
          onResize={resize}
        />
      </section>
      <section
        className="qcms-builder__pane qcms-builder__pane--preview"
        aria-labelledby="qcms-builder-preview-heading"
      >
        <h2 id="qcms-builder-preview-heading" className="qcms-builder__pane-heading">
          {t("builder.pane.preview")}
        </h2>
        <PreviewPane formId={formId} source={source} />
      </section>
    </div>,
  );
}

function StartDraft({ start }: { readonly start: () => Promise<StartDraftState> }) {
  const router = useRouter();
  const hydrated = useIsHydrated();
  const [isPending, startTransition] = useTransition();
  const [failed, setFailed] = useState<string>();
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
    </section>
  );
}

function Actions({
  formId,
  canPublish,
}: {
  readonly formId: string | null;
  readonly canPublish: boolean;
}) {
  if (formId === null) {
    return (
      <div className="qcms-builder__actions" data-testid="qcms-builder-actions">
        <p className="text-sm text-(--color-text-muted)">{t("builder.notYetCreated")}</p>
        <Button variant="secondary" size="md" isDisabled>
          {t("builder.editByHand")}
        </Button>
        <Button variant="secondary" size="md" isDisabled>
          {t("builder.openPreview")}
        </Button>
        <Button variant="primary" size="md" isDisabled>
          {t("builder.publish")}
        </Button>
      </div>
    );
  }
  return (
    <div className="qcms-builder__actions" data-testid="qcms-builder-actions">
      <Link
        className="qcms-button-link qcms-button-link--secondary"
        href={editByHandHref(formId)}
        data-testid="qcms-builder-edit-by-hand"
      >
        {t("builder.editByHand")}
      </Link>
      <Link
        className="qcms-button-link qcms-button-link--secondary"
        href={openPreviewHref(formId)}
        data-testid="qcms-builder-open-preview"
      >
        {t("builder.openPreview")}
      </Link>
      {canPublish ? (
        <Link
          className="qcms-button-link"
          href={builderPublishHref(formId)}
          data-testid="qcms-builder-publish"
        >
          {t("builder.publish")}
        </Link>
      ) : (
        <Button variant="primary" size="md" isDisabled>
          {t("builder.publish")}
        </Button>
      )}
    </div>
  );
}

/** The builder's frame: the heading row's actions, then the assistant pane beside the preview. */
export function BuilderShell({
  formId,
  name,
  userId,
  workspaceId,
  canPublish,
  preview,
  startDraft,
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

  return (
    <div className="qcms-builder" data-testid="qcms-builder" data-form-id={formId ?? ""}>
      <div className="qcms-builder__heading">
        <h1 className="sr-only">{t("builder.heading", { name })}</h1>
        <Actions formId={formId} canPublish={canPublish} />
      </div>
      {startDraft === undefined ? (
        <ConversationProvider
          pathname={formId === null ? NEW_FORM_BUILD_PATH : builderPath(formId)}
          userId={userId}
          storageKey={builderConversationKey(userId, workspaceId, formId)}
        >
          <Panes subject={{ formId, name, userId, workspaceId, draft, edits }} source={preview} />
        </ConversationProvider>
      ) : (
        <StartDraft start={startDraft} />
      )}
    </div>
  );
}
