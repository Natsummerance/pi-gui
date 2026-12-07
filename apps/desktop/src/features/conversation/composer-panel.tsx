import { useTranslation } from "../../i18n";
import {
  type ClipboardEvent,
  type Dispatch,
  type DragEvent,
  type KeyboardEvent,
  type ReactNode,
  type RefObject,
  type SetStateAction,
} from "react";
import type { ExtensionFlagValues, SessionUsageSnapshot } from "@pi-gui/session-driver";
import type { RuntimeSnapshot } from "@pi-gui/session-driver/runtime-types";
import type {
  ComposerAttachment,
  QueuedComposerMessage,
  SessionExtensionNoticeRecord,
  SessionRecord,
} from "../../../contracts/desktop-state";
import type { MentionOption } from "./hooks/use-mention-menu";
import { PlusIcon, StopSquareIcon } from "../../ui/icons";
import type {
  ComposerSlashCommand,
  ComposerSlashCommandSection,
  ComposerSlashOption,
  ComposerSlashOptionEmptyState,
} from "./composer-commands";
import { ComposerSurface } from "./composer-surface";
import { AnnotationChip } from "./annotations/annotation-chip";
import type { TranscriptAnnotations } from "./annotations/use-transcript-annotations";
import { ModelOnboardingNoticeBanner } from "../settings/model-onboarding-notice";
import type {
  ModelOnboardingState,
  ModelOnboardingSettingsSection,
} from "../settings/model-onboarding";
import { ContextMeter } from "./context-meter";
import { ModelSelector } from "./model-selector";
import { ExtensionNotices } from "../extensions/extension-notices";
import { ExtensionFlagsBadge } from "../threads/extension-flags-selector";
import type { ExtensionDockModel } from "../extensions/extension-session-ui";

interface ComposerPanelProps {
  readonly preparingTaskDraft?: boolean;
  readonly selectedSession: SessionRecord;
  readonly lastError?: string;
  readonly runtime?: RuntimeSnapshot;
  readonly usage?: SessionUsageSnapshot;
  /** Flag values this thread's pi session started with. */
  readonly extensionFlags?: ExtensionFlagValues;
  readonly activeSlashCommand?: ComposerSlashCommand;
  readonly activeSlashCommandMeta?: string;
  readonly composerDraft: string;
  readonly setComposerDraft: Dispatch<SetStateAction<string>>;
  readonly composerRef: RefObject<HTMLTextAreaElement | null>;
  readonly attachments: readonly ComposerAttachment[];
  readonly queuedMessages: readonly QueuedComposerMessage[];
  readonly editingQueuedMessageId?: string;
  readonly provider: string | undefined;
  readonly modelId: string | undefined;
  readonly thinkingLevel: string | undefined;
  readonly slashSections: readonly ComposerSlashCommandSection[];
  readonly slashOptions: readonly ComposerSlashOption[];
  readonly selectedSlashCommand?: ComposerSlashCommand;
  readonly selectedSlashOption?: ComposerSlashOption;
  readonly showSlashMenu: boolean;
  readonly showSlashOptionMenu: boolean;
  readonly slashOptionEmptyState?: ComposerSlashOptionEmptyState;
  readonly onClearSlashCommand: () => void;
  readonly onComposerKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  readonly onComposerPaste: (event: ClipboardEvent<HTMLDivElement>) => void;
  readonly onComposerDrop: (event: DragEvent<HTMLDivElement>) => void;
  readonly onPickAttachments: () => void;
  readonly onRemoveAttachment: (attachmentId: string) => void;
  readonly onEditQueuedMessage: (messageId: string) => void;
  readonly onCancelQueuedEdit: () => void;
  readonly onRemoveQueuedMessage: (messageId: string) => void;
  readonly onSteerQueuedMessage: (messageId: string) => void;
  readonly onSelectSlashCommand: (command: ComposerSlashCommand) => void;
  readonly onSelectSlashOption: (option: ComposerSlashOption) => void;
  readonly onSetModel: (provider: string, modelId: string) => void;
  readonly onSetThinking: (level: string) => void;
  readonly modelOnboarding: ModelOnboardingState;
  readonly onOpenModelSettings: (section: ModelOnboardingSettingsSection) => void;
  readonly onSubmit: () => void;
  readonly onStop: () => void;
  readonly showMentionMenu: boolean;
  readonly mentionOptions: readonly MentionOption[];
  readonly selectedMentionIndex: number;
  readonly onSelectMention: (option: MentionOption) => void;
  readonly onEnableMentionExtension: (
    option: Extract<MentionOption, { kind: "extension" }>,
  ) => void;
  readonly pinnedCards?: ReactNode;
  readonly extensionDock?: ExtensionDockModel;
  readonly extensionDockExpanded: boolean;
  readonly onToggleExtensionDock: () => void;
  readonly onDismissExtensionDock: () => void;
  readonly extensionNotices?: readonly SessionExtensionNoticeRecord[];
  readonly annotations: TranscriptAnnotations;
}

export function ComposerPanel({
  preparingTaskDraft = false,
  selectedSession,
  lastError,
  runtime,
  usage,
  extensionFlags,
  activeSlashCommand,
  activeSlashCommandMeta,
  composerDraft,
  setComposerDraft,
  composerRef,
  attachments,
  queuedMessages,
  editingQueuedMessageId,
  provider,
  modelId,
  thinkingLevel,
  slashSections,
  slashOptions,
  selectedSlashCommand,
  selectedSlashOption,
  showSlashMenu,
  showSlashOptionMenu,
  slashOptionEmptyState,
  onClearSlashCommand,
  onComposerKeyDown,
  onComposerPaste,
  onComposerDrop,
  onPickAttachments,
  onRemoveAttachment,
  onEditQueuedMessage,
  onCancelQueuedEdit,
  onRemoveQueuedMessage,
  onSteerQueuedMessage,
  onSelectSlashCommand,
  onSelectSlashOption,
  onSetModel,
  onSetThinking,
  modelOnboarding,
  onOpenModelSettings,
  onSubmit,
  onStop,
  showMentionMenu,
  mentionOptions,
  selectedMentionIndex,
  onSelectMention,
  onEnableMentionExtension,
  pinnedCards,
  extensionDock,
  extensionDockExpanded,
  onToggleExtensionDock,
  onDismissExtensionDock,
  extensionNotices,
  annotations,
}: ComposerPanelProps) {
  const { t } = useTranslation();

  const hasComposerInput =
    composerDraft.trim().length > 0 || attachments.length > 0 || annotations.list.length > 0;
  const isRunning = selectedSession.status === "running";
  const primaryActionIsStop = isRunning && !hasComposerInput;
  const submitLabel = primaryActionIsStop
    ? t("local.copy026")
    : isRunning
      ? t("composer.queueFollowUp")
      : t("local.copy240");
  const actionLabel = t(
    primaryActionIsStop
      ? "composer.stopShort"
      : isRunning
        ? "composer.queueShort"
        : "composer.sendShort",
  );

  return (
    <footer className="composer composer--dock" aria-busy={preparingTaskDraft}>
      <div className="conversation conversation--composer" inert={preparingTaskDraft}>
        <ExtensionNotices notices={extensionNotices} />
        <ComposerSurface
          lastError={lastError}
          activeSlashCommand={activeSlashCommand}
          activeSlashCommandMeta={activeSlashCommandMeta}
          topNotice={
            <ModelOnboardingNoticeBanner
              notice={modelOnboarding.notice}
              onOpenSettings={onOpenModelSettings}
            />
          }
          composerDraft={composerDraft}
          setComposerDraft={setComposerDraft}
          composerRef={composerRef}
          attachments={attachments}
          queuedMessages={queuedMessages}
          editingQueuedMessageId={editingQueuedMessageId}
          slashSections={slashSections}
          slashOptions={slashOptions}
          selectedSlashCommand={selectedSlashCommand}
          selectedSlashOption={selectedSlashOption}
          showSlashMenu={showSlashMenu}
          showSlashOptionMenu={showSlashOptionMenu}
          slashOptionEmptyState={slashOptionEmptyState}
          onClearSlashCommand={onClearSlashCommand}
          onComposerKeyDown={onComposerKeyDown}
          onComposerPaste={onComposerPaste}
          onComposerDrop={onComposerDrop}
          onRemoveAttachment={onRemoveAttachment}
          onEditQueuedMessage={onEditQueuedMessage}
          onCancelQueuedEdit={onCancelQueuedEdit}
          onRemoveQueuedMessage={onRemoveQueuedMessage}
          onSteerQueuedMessage={onSteerQueuedMessage}
          onSelectSlashCommand={onSelectSlashCommand}
          onSelectSlashOption={onSelectSlashOption}
          showMentionMenu={showMentionMenu}
          mentionOptions={mentionOptions}
          selectedMentionIndex={selectedMentionIndex}
          onSelectMention={onSelectMention}
          onEnableMentionExtension={onEnableMentionExtension}
          textareaLabel={t("local.copy023")}
          textareaTestId="composer"
          textareaPlaceholder={t("local.copy239")}
          pinnedCards={pinnedCards}
          extensionDock={extensionDock}
          extensionDockExpanded={extensionDockExpanded}
          onToggleExtensionDock={onToggleExtensionDock}
          onDismissExtensionDock={onDismissExtensionDock}
          annotationChip={
            <AnnotationChip annotations={annotations.list} onRemove={annotations.remove} />
          }
          footer={
            <div className="composer__footer">
              <div className="composer__footer-row">
                <div className="composer__config">
                  <button
                    aria-label={t("local.copy024")}
                    className="icon-button composer__attach"
                    type="button"
                    title={t("local.copy024")}
                    onClick={onPickAttachments}
                  >
                    <PlusIcon />
                  </button>
                  <ModelSelector
                    runtime={runtime}
                    provider={provider}
                    modelId={modelId}
                    thinkingLevel={thinkingLevel}
                    disabled={selectedSession.status === "running"}
                    unselectedModelLabel={modelOnboarding.unselectedModelLabel}
                    emptyModelTitle={modelOnboarding.emptyModelTitle}
                    onSetModel={onSetModel}
                    onSetThinking={onSetThinking}
                  />
                  <ExtensionFlagsBadge values={extensionFlags} />
                </div>
                <div className="composer__actions">
                  <ContextMeter usage={usage} />
                  {isRunning && hasComposerInput ? (
                    <button
                      aria-label={t("local.copy026")}
                      className="icon-button composer__stop"
                      type="button"
                      title={t("local.copy026")}
                      onClick={onStop}
                    >
                      <StopSquareIcon />
                    </button>
                  ) : null}
                  <button
                    aria-label={submitLabel}
                    className={`button button--primary composer__dispatch${primaryActionIsStop ? " composer__stop" : ""}`}
                    data-testid="send"
                    type="button"
                    title={submitLabel}
                    disabled={
                      !primaryActionIsStop &&
                      (!hasComposerInput || modelOnboarding.requiresModelSelection)
                    }
                    onClick={primaryActionIsStop ? onStop : onSubmit}
                  >
                    <span aria-hidden="true">{actionLabel}</span>
                    {primaryActionIsStop ? <StopSquareIcon /> : <DispatchIcon />}
                  </button>
                </div>
              </div>
            </div>
          }
        />
      </div>
      {preparingTaskDraft ? (
        <div className="composer__footer-row">
          <p className="composer__hint" role="status" data-testid="composer-prepare-task-status">
            {t("local.copy025")}
          </p>
          {selectedSession.status === "running" ? (
            <button
              aria-label={t("local.copy026")}
              className="button button--primary button--cta-icon"
              data-testid="stop-while-preparing-task"
              onClick={onStop}
              type="button"
            >
              <StopSquareIcon />
            </button>
          ) : null}
        </div>
      ) : null}
    </footer>
  );
}

function DispatchIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeWidth="1.65"
    >
      <path d="M4 10h11m-4-4 4 4-4 4" />
    </svg>
  );
}
