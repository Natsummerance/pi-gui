import { useTranslation } from "../../i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  SessionTranscriptCustomMessage,
  SessionTranscriptMessage,
} from "@pi-gui/session-driver";
import type {
  DisplayTimelineItem,
  TimelineActivity,
  TimelineCompactionNotice,
  TimelineToolGroup,
  TimelineToolCall,
  TimelineSummary,
  TimelineTurnMarker,
  TimelineWorkingIndicator,
} from "../../../contracts/timeline-types";
import type { ScheduledTaskOrigin } from "../../../contracts/scheduled-tasks";
import { parseCrossProjectMessage } from "../../../contracts/thread-message";
import { extensionToolRowLabel } from "../../../contracts/tool-labels";
import { useExtensionToolLabel } from "../extensions/extension-tool-labels";
import { useRunningLabel } from "./hooks/use-running-label";
import {
  AnnotationMarkers,
  type AnnotationMarker,
  type OpenAnnotation,
} from "./annotations/annotation-markers";
import { parseAnnotatedPrompt } from "./annotations/annotation-prompt";
import { SentAnnotations } from "./annotations/sent-annotations";
import { ExtensionCardItem, type RunExtensionAction } from "./extension-card";
import { ImageAttachmentThumb } from "./image-attachment-thumb";
import { MessageMarkdown } from "./message-markdown";
import { stringifyToolValue, toolOutputImages } from "./tool-output-images";
import { TurnChangesCard, type OpenTurnChange } from "./turn-changes-card";
import type { WorkspaceFileLine } from "./workspace-file-line";
import { InlineDiff, extractDiffFromOutput } from "../../ui/diff-inline";
import {
  ChevronRightIcon,
  CheckIcon,
  CopyIcon,
  DiffIcon,
  FileIcon,
  ForkIcon,
  SparkIcon,
  TerminalIcon,
} from "../../ui/icons";
import { extensionToLanguage } from "../../ui/syntax-highlight";

export function TimelineItem({
  item,
  expandedToolCallIds,
  onToggleToolCall,
  onToggleToolGroup,
  onToggleTurn,
  onNavigateHeading,
  onViewFileInDiff,
  sourceMessageIndex,
  onForkFromMessage,
  onOpenTurnChange,
  scheduledOrigin,
  workspacePath,
  onOpenWorkspaceFileLine,
  onExtensionAction,
  annotationMarkers,
  onOpenAnnotation,
}: {
  readonly item: DisplayTimelineItem;
  readonly expandedToolCallIds?: ReadonlySet<string>;
  readonly onToggleToolCall?: (callId: string) => void;
  readonly onToggleToolGroup?: (id: string, expanded: boolean) => void;
  readonly onToggleTurn?: (id: string, expanded: boolean) => void;
  readonly onNavigateHeading?: (element: HTMLElement) => void;
  readonly onViewFileInDiff?: (path: string) => void;
  readonly sourceMessageIndex?: number;
  readonly onForkFromMessage?: (messageIndex: number, preview?: string) => void;
  readonly onOpenTurnChange?: OpenTurnChange;
  readonly scheduledOrigin?: ScheduledTaskOrigin;
  readonly workspacePath?: string;
  readonly onOpenWorkspaceFileLine?: (target: WorkspaceFileLine) => void;
  readonly onExtensionAction?: RunExtensionAction;
  readonly annotationMarkers?: readonly AnnotationMarker[];
  readonly onOpenAnnotation?: OpenAnnotation;
}) {
  switch (item.kind) {
    case "turn-marker":
      return <TimelineTurnMarkerItem item={item} onToggle={onToggleTurn} />;
    case "working":
      return <TimelineWorkingItem item={item} />;
    case "tool-group":
      return <TimelineToolGroupItem item={item} onToggle={onToggleToolGroup} />;
    case "compaction-notice":
      return <TimelineCompactionItem item={item} />;
    case "turn-changes":
      return <TurnChangesCard turn={item.turn} onOpen={onOpenTurnChange} />;
    case "message":
      return (
        <TimelineMessage
          item={item}
          sourceMessageIndex={sourceMessageIndex}
          onForkFromMessage={onForkFromMessage}
          onOpenWorkspaceFileLine={onOpenWorkspaceFileLine}
          onNavigateHeading={onNavigateHeading}
          scheduledOrigin={scheduledOrigin}
          workspacePath={workspacePath}
          annotationMarkers={annotationMarkers}
          onOpenAnnotation={onOpenAnnotation}
        />
      );
    case "activity":
      return <TimelineActivityItem item={item} />;
    case "tool":
      return (
        <TimelineToolCallItem
          item={item}
          expanded={expandedToolCallIds?.has(item.callId) ?? false}
          onToggle={onToggleToolCall}
          onViewFileInDiff={onViewFileInDiff}
        />
      );
    case "summary":
      return <TimelineSummaryItem item={item} />;
    case "custom":
      return <TimelineCustomMessage item={item} />;
    case "card":
      return <ExtensionCardItem card={item.card} onAction={onExtensionAction} />;
    default:
      return unhandledTimelineItem(item);
  }
}

function unhandledTimelineItem(item: never): null {
  console.warn("[timeline] unhandled item kind", item);
  return null;
}

/** An extension message, drawn like terminal pi: its customType labels the markdown. */
function TimelineCustomMessage({ item }: { readonly item: SessionTranscriptCustomMessage }) {
  return (
    <article className="timeline-item timeline-item--custom" data-testid="timeline-custom-message">
      <div className="timeline-item__custom-type">{item.customType}</div>
      <MessageMarkdown text={item.text} />
    </article>
  );
}

function TimelineMessage({
  item,
  sourceMessageIndex,
  onForkFromMessage,
  scheduledOrigin,
  workspacePath,
  onOpenWorkspaceFileLine,
  onNavigateHeading,
  annotationMarkers,
  onOpenAnnotation,
}: {
  readonly item: SessionTranscriptMessage & { readonly turnUsage?: TimelineTurnMarker };
  readonly sourceMessageIndex?: number;
  readonly onForkFromMessage?: (messageIndex: number, preview?: string) => void;
  readonly scheduledOrigin?: ScheduledTaskOrigin;
  readonly workspacePath?: string;
  readonly onOpenWorkspaceFileLine?: (target: WorkspaceFileLine) => void;
  readonly onNavigateHeading?: (element: HTMLElement) => void;
  readonly annotationMarkers?: readonly AnnotationMarker[];
  readonly onOpenAnnotation?: OpenAnnotation;
}) {
  const { t, locale } = useTranslation();

  const articleRef = useRef<HTMLElement | null>(null);
  const crossProject = useMemo(
    () => (item.role === "user" ? parseCrossProjectMessage(item.text) : null),
    [item.role, item.text],
  );
  const annotated = useMemo(
    () => (item.role === "user" ? parseAnnotatedPrompt(item.text) : null),
    [item.role, item.text],
  );
  const markers =
    annotationMarkers?.length && onOpenAnnotation ? (
      <AnnotationMarkers
        articleRef={articleRef}
        markers={annotationMarkers}
        messageId={item.id}
        onOpen={onOpenAnnotation}
      />
    ) : null;
  const time = useMemo(() => {
    const timestamp = Date.parse(item.createdAt);
    return Number.isFinite(timestamp)
      ? new Intl.DateTimeFormat(locale, { hour: "numeric", minute: "2-digit" }).format(timestamp)
      : undefined;
  }, [item.createdAt, locale]);
  const clock = time ? <time dateTime={item.createdAt}>{time}</time> : null;

  if (item.role === "user") {
    const body = annotated ? annotated.body : (crossProject?.body ?? item.text);
    return (
      <article className="timeline-item timeline-item--user pi-reader__prompt" ref={articleRef}>
        <div className="timeline-item__user-stack">
          <header className="pi-reader__message-head pi-reader__message-head--prompt">
            {scheduledOrigin ? (
              <span data-testid="sent-by-scheduled-task">{t("local.copy069")}</span>
            ) : null}
            {crossProject ? (
              <span data-testid="message-project-origin">
                {t("local.copy070")}
                {crossProject.project}
              </span>
            ) : null}
            {!scheduledOrigin && !crossProject ? <span>{t("reader.you")}</span> : null}
            {clock}
          </header>
          <div className="timeline-item__bubble">
            <MessageAttachments attachments={item.attachments} />
            {annotated ? <SentAnnotations annotations={annotated.annotations} /> : null}
            {annotated && !body.trim() ? null : <MessageMarkdown annotationRoot text={body} />}
          </div>
        </div>
        <span className="pi-reader__user-mark" aria-hidden="true">
          {t("reader.you").slice(0, 1).toLocaleUpperCase(locale)}
        </span>
        {markers}
      </article>
    );
  }

  if (item.role === "branchSummary" || item.role === "compactionSummary") {
    return (
      <article className="timeline-item timeline-item--summary-card pi-reader__checkpoint">
        <header className="pi-reader__message-head">
          <span className="pi-reader__checkpoint-glyph" aria-hidden="true">
            <SparkIcon />
          </span>
          {t(
            item.role === "branchSummary" ? "activity.branchSummary" : "activity.compactionSummary",
          )}
          {clock}
        </header>
        <MessageMarkdown text={item.text} />
      </article>
    );
  }

  // The row stays while a run streams (Fork is disabled then), so the transcript never
  // shifts by the row's height when a run starts or ends.
  const forkable = sourceMessageIndex !== undefined;
  return (
    <article className="timeline-item timeline-item--assistant pi-reader__reply" ref={articleRef}>
      <div className="pi-reader__reply-content">
        <MessageMarkdown
          annotationRoot
          onNavigateHeading={onNavigateHeading}
          onOpenWorkspaceFileLine={onOpenWorkspaceFileLine}
          text={item.text}
          workspacePath={workspacePath}
        />
        {forkable || item.text ? (
          <footer className="timeline-item__actions pi-reader__reply-actions">
            {item.text ? <CopyReplyButton text={item.text} /> : null}
            {forkable ? (
              <button
                type="button"
                className="timeline-item__action"
                title={onForkFromMessage ? t("local.copy071") : t("activity.forkAfterRun")}
                aria-label={t("local.copy071")}
                data-testid="fork-from-message"
                disabled={!onForkFromMessage}
                onClick={() => onForkFromMessage?.(sourceMessageIndex, item.text)}
              >
                <ForkIcon />
                <span className="timeline-item__action-label">{t("local.copy072")}</span>
              </button>
            ) : null}
            {item.turnUsage?.tokens ? <TurnUsage item={item.turnUsage} /> : null}
            {clock}
          </footer>
        ) : clock ? (
          <footer className="timeline-item__actions pi-reader__reply-actions">{clock}</footer>
        ) : null}
      </div>
      {markers}
    </article>
  );
}

function MessageAttachments({
  attachments,
}: {
  readonly attachments: SessionTranscriptMessage["attachments"];
}) {
  const { t } = useTranslation();
  if (!attachments?.length) return null;
  return (
    <div className="timeline-item__attachments" aria-label={t("reader.attachments")}>
      {attachments.map((attachment, index) =>
        attachment.kind === "image" ? (
          <ImageAttachmentThumb
            className="timeline-item__attachment timeline-item__attachment--image"
            key={index}
            name={attachment.name ?? t("reader.attachment", { number: index + 1 })}
            src={`data:${attachment.mimeType};base64,${attachment.data}`}
          />
        ) : (
          <div
            className="timeline-item__attachment timeline-item__attachment--file"
            key={index}
            title={attachment.fsPath}
          >
            <span className="timeline-item__attachment-icon" aria-hidden="true">
              <FileIcon />
            </span>
            <span className="timeline-item__attachment-name">{attachment.name}</span>
          </div>
        ),
      )}
    </div>
  );
}

function CopyReplyButton({ text }: { readonly text: string }) {
  const { t } = useTranslation();
  const [status, setStatus] = useState<"idle" | "copied" | "failed">("idle");
  useEffect(() => {
    if (status === "idle") return;
    const timer = window.setTimeout(() => setStatus("idle"), 1600);
    return () => window.clearTimeout(timer);
  }, [status]);
  const label = t(
    status === "copied"
      ? "activity.replyCopied"
      : status === "failed"
        ? "activity.replyCopyFailed"
        : "activity.copyReply",
  );
  return (
    <button
      type="button"
      className="timeline-item__action"
      title={label}
      aria-label={label}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setStatus("copied");
        } catch {
          setStatus("failed");
        }
      }}
    >
      {status === "copied" ? <CheckIcon /> : <CopyIcon />}
      <span aria-live="polite" className="sr-only">
        {status === "idle" ? "" : label}
      </span>
    </button>
  );
}

function TimelineActivityItem({ item }: { readonly item: TimelineActivity }) {
  return (
    <div className={`timeline-activity timeline-activity--${item.tone ?? "neutral"}`}>
      <span className="timeline-activity__label">{item.label}</span>
      {item.detail ? <span className="timeline-activity__detail">{item.detail}</span> : null}
      {item.metadata ? <span className="timeline-activity__meta">{item.metadata}</span> : null}
    </div>
  );
}

function TimelineToolGroupItem({
  item,
  onToggle,
}: {
  readonly item: TimelineToolGroup;
  readonly onToggle?: (id: string, expanded: boolean) => void;
}) {
  const { t } = useTranslation();
  return (
    <button
      className="timeline-tool-group pi-reader__worklog"
      type="button"
      aria-expanded={item.expanded}
      disabled={item.forcedOpen}
      data-testid="timeline-tool-group"
      onClick={() => onToggle?.(item.id, !item.expanded)}
    >
      <span className="timeline-tool-group__glyph" aria-hidden="true">
        <TerminalIcon />
      </span>
      <span className="pi-reader__worklog-copy">
        <strong>{t("reader.worklog")}</strong>
        <span className="pi-reader__worklog-badges">
          <span>{t("activity.toolGroup", { count: item.count })}</span>
          {item.running > 0 ? (
            <span className="timeline-tool-group__active">
              {t("activity.toolGroupRunning", { count: item.running })}
            </span>
          ) : null}
          {item.failed > 0 ? (
            <span className="timeline-tool-group__failed">
              {t("activity.toolGroupFailed", { count: item.failed })}
            </span>
          ) : null}
        </span>
      </span>
      <span className="timeline-tool-group__chevron" aria-hidden="true">
        <ChevronRightIcon />
      </span>
    </button>
  );
}

function TimelineCompactionItem({ item }: { readonly item: TimelineCompactionNotice }) {
  const { t } = useTranslation();
  const labels = {
    running: "activity.compacting",
    completed: "activity.compacted",
    failed: "activity.compactionFailed",
    cancelled: "activity.compactionCancelled",
  } as const;
  return (
    <div
      className={`timeline-compaction timeline-compaction--${item.state}`}
      role="status"
      data-testid="compaction-status"
    >
      <span className="timeline-compaction__glyph" aria-hidden="true">
        <SparkIcon />
      </span>
      {t(labels[item.state])}
    </div>
  );
}

function TimelineToolCallItem({
  item,
  expanded,
  onToggle,
  onViewFileInDiff,
}: {
  readonly item: TimelineToolCall;
  readonly expanded: boolean;
  readonly onToggle?: (callId: string) => void;
  readonly onViewFileInDiff?: (path: string) => void;
}) {
  const { t } = useTranslation();

  const hasContent = item.input !== undefined || item.output !== undefined;
  // An extension's tool shows the label it registered instead of a guess from its name.
  const extensionLabel = useExtensionToolLabel(item.toolName);
  const writeTool = isWriteTool(item.toolName);
  const diffText = writeTool ? extractDiffFromOutput(item.output) : undefined;
  const diffStats = diffText ? countDiffStats(diffText) : undefined;
  const compactLabel =
    extensionLabel === undefined
      ? buildCompactLabel(item, t)
      : extensionToolRowLabel(extensionLabel, item.input);
  const filePath = writeTool ? extractFilename(item.input) || undefined : undefined;
  const diffLanguage = diffText && filePath ? extensionToLanguage(filePath) : undefined;
  const inlineDetail = item.status === "error" ? item.detail : undefined;
  const images = toolOutputImages(item.output);

  const [copyStatus, setCopyStatus] = useState<"idle" | "copied" | "failed">("idle");
  const [showFullOutput, setShowFullOutput] = useState(false);
  const fullOutput = useMemo(
    () => formatToolContent(item.input, item.output),
    [item.input, item.output],
  );
  const outputTruncated = !diffText && fullOutput.length > 24000;
  useEffect(() => {
    if (copyStatus === "idle") return;
    const timer = window.setTimeout(() => setCopyStatus("idle"), 2000);
    return () => window.clearTimeout(timer);
  }, [copyStatus]);
  const copyLabel =
    copyStatus === "copied"
      ? t("conversation.toolCopied")
      : copyStatus === "failed"
        ? t("conversation.toolCopyFailed")
        : t("local.copy073");
  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(diffText ?? fullOutput);
      setCopyStatus("copied");
    } catch {
      setCopyStatus("failed");
    }
  };

  return (
    <article className={`timeline-tool timeline-tool--${item.status}`}>
      <div className="timeline-tool__header-row">
        <span className="timeline-tool__glyph" aria-hidden="true">
          {extensionLabel === undefined || diffText ? toolGlyph(item.toolName) : <SparkIcon />}
        </span>
        <button
          className="timeline-tool__header"
          type="button"
          aria-expanded={expanded}
          title={extractFilename(item.input) || compactLabel}
          disabled={!hasContent}
          onClick={() => onToggle?.(item.callId)}
        >
          {hasContent ? (
            <span
              className={`timeline-tool__chevron ${expanded ? "timeline-tool__chevron--expanded" : ""}`}
            >
              <ChevronRightIcon />
            </span>
          ) : null}
          <span className="timeline-tool__label">{compactLabel}</span>
          {inlineDetail ? <span className="timeline-tool__detail">{inlineDetail}</span> : null}
          {diffStats ? (
            <span className="timeline-tool__diff-stats">
              <span className="timeline-tool__stat-add">+{diffStats.added}</span>{" "}
              <span className="timeline-tool__stat-del">-{diffStats.removed}</span>
            </span>
          ) : null}
          <span className="timeline-tool__meta-inline">
            <span className="timeline-tool__status-pip" aria-hidden="true" />
            {`${item.toolName} \u00b7 ${statusLabel(item.status, t)}`}
          </span>
        </button>
        {filePath && onViewFileInDiff ? (
          <button
            aria-label={t("activity.viewChanges", { path: filePath })}
            className="icon-button timeline-tool__view-in-diff"
            data-testid="timeline-tool-view-in-diff"
            type="button"
            onClick={(event) => {
              event.stopPropagation();
              onViewFileInDiff(filePath);
            }}
          >
            <DiffIcon />
          </button>
        ) : null}
      </div>
      {images.length > 0 ? (
        // Shown while collapsed too: an image a tool made is a result in itself.
        <div className="timeline-tool__images" data-testid="timeline-tool-images">
          {images.map((image, index) => (
            <ImageAttachmentThumb
              className="timeline-tool__image"
              key={`${item.callId}:${index}`}
              name={`${item.toolName} image ${index + 1}`}
              src={image.src}
            />
          ))}
        </div>
      ) : null}
      {expanded && hasContent ? (
        <div className="timeline-tool__body">
          {diffText ? (
            <>
              <div className="timeline-tool__diff-header">
                <span className="timeline-tool__diff-filename">
                  {extractFilename(item.input)}
                  {diffStats ? (
                    <span className="timeline-tool__diff-stats">
                      {" "}
                      <span className="timeline-tool__stat-add">+{diffStats.added}</span>{" "}
                      <span className="timeline-tool__stat-del">-{diffStats.removed}</span>
                    </span>
                  ) : null}
                </span>
                <button
                  className="icon-button timeline-tool__copy"
                  type="button"
                  onClick={handleCopy}
                  aria-label={copyLabel}
                  title={copyLabel}
                >
                  {copyStatus === "copied" ? <CheckIcon /> : <CopyIcon />}
                  <span className="sr-only" aria-live="polite">
                    {copyStatus === "idle" ? "" : copyLabel}
                  </span>
                </button>
              </div>
              <InlineDiff diff={diffText} language={diffLanguage} />
            </>
          ) : (
            <>
              <div className="timeline-tool__body-actions">
                <button
                  className="icon-button timeline-tool__copy"
                  type="button"
                  onClick={handleCopy}
                  aria-label={copyLabel}
                  title={copyLabel}
                >
                  {copyStatus === "copied" ? <CheckIcon /> : <CopyIcon />}
                  <span className="sr-only" aria-live="polite">
                    {copyStatus === "idle" ? "" : copyLabel}
                  </span>
                </button>
              </div>
              <pre className="timeline-tool__pre" tabIndex={0}>
                {outputTruncated && !showFullOutput ? fullOutput.slice(0, 24000) : fullOutput}
              </pre>
              {outputTruncated ? (
                <div className="timeline-tool__more">
                  <span>{!showFullOutput ? t("conversation.toolTruncated") : ""}</span>
                  <button
                    type="button"
                    aria-expanded={showFullOutput}
                    onClick={() => setShowFullOutput((current) => !current)}
                  >
                    {t(showFullOutput ? "conversation.toolShowLess" : "conversation.toolShowAll")}
                  </button>
                </div>
              ) : null}
            </>
          )}
        </div>
      ) : null}
    </article>
  );
}

function isWriteTool(toolName: string): boolean {
  return /write|edit|patch|apply/i.test(toolName);
}

function toolGlyph(toolName: string) {
  if (isWriteTool(toolName)) {
    return <DiffIcon />;
  }
  if (/bash|shell|exec|terminal|command|run/i.test(toolName)) {
    return <TerminalIcon />;
  }
  if (/read|view|cat|open|file|glob|grep|search|ls/i.test(toolName)) {
    return <FileIcon />;
  }
  return <SparkIcon />;
}

function buildCompactLabel(
  item: TimelineToolCall,
  t: ReturnType<typeof useTranslation>["t"],
): string {
  if (isWriteTool(item.toolName)) {
    const filename = extractFilename(item.input);
    if (filename) {
      return t("activity.edited", { path: shortenPath(filename) });
    }
  }
  if (item.toolName === "bash" && item.label.startsWith("Ran bash: ")) {
    return t("activity.ranBash", { command: item.label.slice(10) });
  }
  if (item.toolName === "read" && item.label.startsWith("Read ")) {
    return t("activity.read", { path: item.label.slice(5) });
  }
  return item.label;
}

function extractFilename(input: unknown): string {
  if (typeof input === "object" && input !== null) {
    const record = input as Record<string, unknown>;
    const path = record.file_path ?? record.filePath ?? record.path ?? record.filename;
    if (typeof path === "string") {
      return path;
    }
  }
  return "";
}

function shortenPath(filePath: string): string {
  // Show last 2-3 path segments for readability
  const parts = filePath.split("/");
  if (parts.length <= 3) {
    return filePath;
  }
  return parts.slice(-3).join("/");
}

function countDiffStats(diff: string): { added: number; removed: number } {
  let added = 0;
  let removed = 0;
  for (const line of diff.split("\n")) {
    if (line.startsWith("+") && !line.startsWith("+++")) {
      added += 1;
    } else if (line.startsWith("-") && !line.startsWith("---")) {
      removed += 1;
    }
  }
  return { added, removed };
}

function formatToolContent(input: unknown, output: unknown): string {
  const parts: string[] = [];
  if (input !== undefined) {
    parts.push(typeof input === "string" ? input : stringifyToolValue(input));
  }
  if (output !== undefined) {
    parts.push(typeof output === "string" ? output : stringifyToolValue(output));
  }
  return parts.join("\n\n");
}

function statusLabel(
  status: "running" | "success" | "error",
  t: ReturnType<typeof useTranslation>["t"],
) {
  if (status === "running") return t("activity.running");
  if (status === "success") return t("activity.done");
  return t("activity.failed");
}

function TimelineTurnMarkerItem({
  item,
  onToggle,
}: {
  readonly item: TimelineTurnMarker;
  readonly onToggle?: (id: string, expanded: boolean) => void;
}) {
  const { t, locale } = useTranslation();
  const duration =
    item.durationMs === undefined ? undefined : formatWorkedDuration(item.durationMs);
  const localizedDuration =
    locale === "zh-CN"
      ? duration?.replace(/h/g, "小时").replace(/m/g, "分").replace(/s/g, "秒")
      : duration;
  return (
    <div className="timeline-turn-marker" data-testid="timeline-turn-marker">
      <div className="timeline-turn-marker__stats">
        {item.hasProcess ? (
          <button
            className="timeline-turn-marker__label timeline-turn-marker__toggle"
            type="button"
            aria-expanded={item.expanded}
            disabled={item.forcedOpen}
            onClick={() => onToggle?.(item.id, !item.expanded)}
          >
            {localizedDuration
              ? t("activity.worked", { duration: localizedDuration })
              : t("reader.worklog")}
            <ChevronRightIcon />
          </button>
        ) : localizedDuration ? (
          <span className="timeline-turn-marker__label">
            {t("activity.worked", { duration: localizedDuration })}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function TurnUsage({ item }: { readonly item: TimelineTurnMarker }) {
  const { t, locale } = useTranslation();
  const tokens = item.tokens;
  if (!tokens) return null;
  const number = new Intl.NumberFormat(locale);
  return (
    <details className="timeline-turn-marker__usage">
      <summary>
        {t("activity.turnTokens", {
          total: number.format(tokens.input + tokens.output + tokens.cacheRead + tokens.cacheWrite),
        })}
      </summary>
      <dl>
        <dt>{t("activity.turnInput")}</dt>
        <dd>{number.format(tokens.input)}</dd>
        <dt>{t("activity.turnOutput")}</dt>
        <dd>{number.format(tokens.output)}</dd>
        <dt>{t("activity.turnCacheRead")}</dt>
        <dd>{number.format(tokens.cacheRead)}</dd>
        <dt>{t("activity.turnCacheWrite")}</dt>
        <dd>{number.format(tokens.cacheWrite)}</dd>
        {item.durationMs && item.durationMs > 0 ? (
          <>
            <dt>{t("activity.turnRate")}</dt>
            <dd>
              {number.format(Math.round(((tokens.output * 1000) / item.durationMs) * 10) / 10)}{" "}
              tok/s
            </dd>
          </>
        ) : null}
      </dl>
    </details>
  );
}

function TimelineWorkingItem({ item }: { readonly item: TimelineWorkingIndicator }) {
  const label = useRunningLabel(item.startedAt);
  return (
    <div className="timeline-working" data-testid="timeline-working">
      <span className="timeline-working__label">{label}</span>
    </div>
  );
}

function formatWorkedDuration(durationMs: number): string {
  const totalSeconds = Math.max(1, Math.round(durationMs / 1000));
  if (totalSeconds < 60) {
    return `${totalSeconds}s`;
  }
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes < 60) {
    return seconds > 0 ? `${minutes}m ${seconds}s` : `${minutes}m`;
  }
  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;
  return remMinutes > 0 ? `${hours}h ${remMinutes}m` : `${hours}h`;
}

function TimelineSummaryItem({ item }: { readonly item: TimelineSummary }) {
  if (item.presentation === "divider") {
    return (
      <div className="timeline-summary">
        <span>{item.label}</span>
        {item.metadata ? <span className="timeline-summary__meta">{item.metadata}</span> : null}
      </div>
    );
  }

  return (
    <div className="timeline-activity timeline-activity--summary">
      <span className="timeline-activity__label">{item.label}</span>
      {item.metadata ? <span className="timeline-activity__meta">{item.metadata}</span> : null}
    </div>
  );
}
