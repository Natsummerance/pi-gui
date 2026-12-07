import { useTranslation } from "../../i18n";
import {
  memo,
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import type {
  DisplayTimelineItem,
  TimelineTranscriptItem,
} from "../../../contracts/timeline-types";
import type { ScheduledTaskOrigin } from "../../../contracts/scheduled-tasks";
import type { ExtensionToolLabels } from "../../../contracts/tool-labels";
import { ExtensionToolLabelsContext } from "../extensions/extension-tool-labels";
import type { TimelineViewport } from "./hooks/use-timeline-viewport";
import type { AnnotationMarker, OpenAnnotation } from "./annotations/annotation-markers";
import { useAnnotationSelection } from "./annotations/annotation-selection";
import type { TranscriptAnnotations } from "./annotations/use-transcript-annotations";
import { ThreadSearchBar } from "./thread-search";
import type { RunExtensionAction } from "./extension-card";
import { TimelineItem } from "./timeline-item";
import { sameRowContent, type TimelineRow } from "./timeline-layout";
import type { OpenTurnChange } from "./turn-changes-card";
import type { WorkspaceFileLine } from "./workspace-file-line";
import { SparkIcon } from "../../ui/icons";
import "./turn-navigator.css";

interface ThreadSearchModel {
  readonly isOpen: boolean;
  readonly query: string;
  readonly matchCount: number;
  readonly activeIndex: number;
  readonly inputRef: RefObject<HTMLInputElement | null>;
  readonly search: (query: string) => void;
  readonly goToMatch: (direction: 1 | -1) => void;
  readonly close: () => void;
}
interface ConversationTimelineProps {
  readonly transcript: readonly TimelineTranscriptItem[];
  /** A run with nothing in the transcript yet still shows its Working line, not the empty state. */
  readonly running: boolean;
  readonly isTranscriptLoading: boolean;
  readonly transcriptFailed?: { readonly retrying: boolean } | null;
  readonly onRetryTranscript?: () => void;
  readonly viewport: TimelineViewport;
  readonly threadSearch: ThreadSearchModel;
  readonly onViewFileInDiff?: (path: string) => void;
  readonly onOpenTurnChange?: OpenTurnChange;
  readonly onForkFromMessage?: (messageIndex: number, preview?: string) => void;
  readonly onOpenWorkspaceFileLine?: (target: WorkspaceFileLine) => void;
  readonly onExtensionAction?: RunExtensionAction;
  readonly extensionToolLabels: ExtensionToolLabels;
  readonly scheduledOrigins?: ReadonlyMap<string, ScheduledTaskOrigin>;
  readonly workspacePath?: string;
  readonly annotations?: TranscriptAnnotations;
  readonly platform: NodeJS.Platform;
}
const NO_MARKERS: readonly AnnotationMarker[] = [];
export function ConversationTimeline({
  transcript,
  running,
  isTranscriptLoading,
  transcriptFailed = null,
  onRetryTranscript,
  viewport,
  threadSearch,
  onViewFileInDiff,
  onOpenTurnChange,
  onForkFromMessage,
  onOpenWorkspaceFileLine,
  onExtensionAction,
  extensionToolLabels,
  scheduledOrigins,
  workspacePath,
  annotations,
  platform,
}: ConversationTimelineProps) {
  const { t } = useTranslation();

  const surfaceRef = useRef<HTMLDivElement | null>(null);
  const annotationSelection = useAnnotationSelection({
    paneRef: surfaceRef,
    annotations,
    platform,
  });
  const annotationList = annotations?.list;
  // Keyed by every id an annotation knows its message by: a row keeps its live id after it
  // is saved, and a reload shows it by its saved id.
  const markersByMessage = useMemo(() => {
    const markers = new Map<string, AnnotationMarker[]>();
    annotationList?.forEach(({ id, messageIds, start, end, anchorText }, index) => {
      const entry = { id, number: index + 1, start, end, anchorText };
      for (const messageId of messageIds) {
        markers.set(messageId, [...(markers.get(messageId) ?? []), entry]);
      }
    });
    return markers;
  }, [annotationList]);
  const [expandedToolCallIds, setExpandedToolCallIds] = useState<Set<string>>(() => new Set());
  const toggleToolCall = useCallback(
    (id: string) =>
      setExpandedToolCallIds((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      }),
    [],
  );
  useLayoutEffect(() => {
    const available = new Set(
      transcript.filter((item) => item.kind === "tool").map((item) => item.callId),
    );
    setExpandedToolCallIds((current) => {
      if ([...current].every((id) => available.has(id))) return current;
      return new Set([...current].filter((id) => available.has(id)));
    });
  }, [transcript]);
  const renderedMessageIndexById = useMemo(() => {
    const indices = new Map<string, number>();
    let index = 0;
    for (const item of transcript) if (item.kind === "message") indices.set(item.id, index++);
    return indices;
  }, [transcript]);
  const turns = useMemo(() => {
    const result: { id: string; prompt: string; reply: string }[] = [];
    let pending: { id: string; prompt: string; reply: string } | undefined;
    for (const item of transcript) {
      if (item.kind !== "message") continue;
      if (item.role === "user") {
        if (pending?.reply) result.push(pending);
        pending = { id: item.id, prompt: item.text, reply: "" };
      } else if (item.role === "assistant" && pending && item.text.trim()) {
        pending.reply = item.text;
      }
    }
    if (!running && pending?.reply) result.push(pending);
    return result;
  }, [transcript, running]);
  return (
    <ExtensionToolLabelsContext.Provider value={extensionToolLabels}>
      <section
        className="timeline-surface pi-reader"
        ref={surfaceRef}
        aria-label={t("reader.conversation")}
      >
        <div className="timeline-column pi-reader__column">
          {threadSearch.isOpen ? (
            <header className="pi-reader__find">
              <ThreadSearchBar
                query={threadSearch.query}
                matchCount={threadSearch.matchCount}
                activeIndex={threadSearch.activeIndex}
                inputRef={threadSearch.inputRef}
                onSearch={threadSearch.search}
                onNext={() => threadSearch.goToMatch(1)}
                onPrev={() => threadSearch.goToMatch(-1)}
                onClose={threadSearch.close}
              />
            </header>
          ) : null}
          <div
            className="timeline-pane timeline-pane--thread pi-reader__viewport"
            data-testid="timeline-pane"
            ref={viewport.attachPane}
            tabIndex={0}
          >
            {transcriptFailed ? (
              <div className="timeline" data-testid="transcript">
                <TranscriptHydrateError
                  retrying={transcriptFailed.retrying}
                  onRetry={onRetryTranscript}
                />
              </div>
            ) : isTranscriptLoading ? (
              <div className="timeline" data-testid="transcript">
                <TranscriptSkeleton />
              </div>
            ) : transcript.length === 0 && !running && viewport.visibleRows.length === 0 ? (
              <div className="timeline" data-testid="transcript">
                <TranscriptEmptyState />
              </div>
            ) : (
              <div
                className="timeline timeline--virtualized"
                id="conversation-transcript"
                data-testid="transcript"
                style={{ height: viewport.totalHeight }}
              >
                {viewport.visibleRows.map(({ item, top, height }, index, rows) => (
                  <MeasuredTimelineItem
                    key={item.id}
                    item={item}
                    offset={top - rowBottom(rows[index - 1])}
                    height={height}
                    className="timeline__virtual-row pi-reader__entry"
                    onHeightChange={viewport.measureRow}
                    generation={viewport.layoutGeneration}
                    expandedToolCallIds={expandedToolCallIds}
                    onToggleToolCall={toggleToolCall}
                    onToggleToolGroup={viewport.toggleToolGroup}
                    onToggleTurn={viewport.toggleTurn}
                    onNavigateHeading={viewport.navigateToElement}
                    onViewFileInDiff={onViewFileInDiff}
                    onOpenTurnChange={onOpenTurnChange}
                    sourceMessageIndex={renderedMessageIndexById.get(item.id)}
                    onForkFromMessage={onForkFromMessage}
                    onOpenWorkspaceFileLine={onOpenWorkspaceFileLine}
                    onExtensionAction={onExtensionAction}
                    workspacePath={workspacePath}
                    annotationMarkers={
                      markersByMessage.get(item.id) ??
                      (item.kind === "message" && item.sourceMessageId
                        ? markersByMessage.get(item.sourceMessageId)
                        : undefined) ??
                      NO_MARKERS
                    }
                    onOpenAnnotation={annotationSelection.openAnnotation}
                    scheduledOrigin={
                      item.kind === "message" ? scheduledOrigins?.get(item.id) : undefined
                    }
                  />
                ))}
              </div>
            )}
          </div>
          {turns.length > 0 && !isTranscriptLoading && !transcriptFailed ? (
            <TurnNavigator
              turns={turns}
              activeId={viewport.activeTurnId}
              onNavigate={viewport.navigateToRow}
            />
          ) : null}
          {!transcriptFailed && viewport.showJumpToLatest ? (
            <ReaderJump onClick={viewport.jumpToLatest}>{t("local.copy042")}</ReaderJump>
          ) : null}
        </div>
        {annotationSelection.layer}
      </section>
    </ExtensionToolLabelsContext.Provider>
  );
}

function TurnNavigator({
  turns,
  activeId,
  onNavigate,
}: {
  readonly turns: readonly { id: string; prompt: string; reply: string }[];
  readonly activeId?: string;
  readonly onNavigate: (id: string) => void;
}) {
  const { t } = useTranslation();
  const [preview, setPreview] = useState<{ id: string; x: number; y: number } | null>(null);
  const previewId = useId();
  const shorten = (value: string) => {
    const text = Array.from(value.slice(0, 1024).replace(/\s+/g, " ").trim());
    return text.slice(0, 150).join("") + (value.length > 1024 || text.length > 150 ? "…" : "");
  };
  const selected = preview ? turns.find((turn) => turn.id === preview.id) : undefined;
  const show = (id: string, target: HTMLElement) => {
    const rect = target.getBoundingClientRect();
    setPreview({
      id,
      x: Math.max(8, Math.min(window.innerWidth - Math.min(320, window.innerWidth * 0.45) - 8, rect.right + 8)),
      y: Math.max(8, Math.min(window.innerHeight - 200, rect.top - 16)),
    });
  };
  return (
    <>
      <nav
        className="turn-navigator"
        aria-label={t("reader.turnNavigation")}
        data-testid="turn-navigator"
        onScroll={() => setPreview(null)}
      >
        {turns.map((turn, index) => (
          <button
            type="button"
            key={turn.id}
            data-testid="turn-nav-item"
            className="turn-navigator__item"
            aria-current={activeId === turn.id ? "location" : undefined}
            aria-label={t("reader.turnNumber", { number: index + 1 })}
            aria-describedby={preview?.id === turn.id ? previewId : undefined}
            onPointerEnter={(event) => show(turn.id, event.currentTarget)}
            onPointerLeave={() => setPreview(null)}
            onFocus={(event) => show(turn.id, event.currentTarget)}
            onBlur={() => setPreview(null)}
            onClick={() => {
              setPreview(null);
              onNavigate(turn.id);
            }}
          >
            <span className="turn-navigator__tick" aria-hidden="true" />
          </button>
        ))}
      </nav>
      {selected && preview
        ? createPortal(
            <div
              className="turn-navigator__preview"
              role="tooltip"
              style={{ left: preview.x, top: preview.y }}
            >
              <strong>{t("reader.turnPrompt")}</strong>
              <span>{shorten(selected.prompt)}</span>
              <strong>{t("reader.turnReply")}</strong>
              <span>{shorten(selected.reply)}</span>
            </div>,
            document.body,
          )
        : null}
    </>
  );
}

function ReaderJump({
  children,
  onClick,
}: {
  readonly children: ReactNode;
  readonly onClick: () => void;
}) {
  return (
    <button
      className="timeline-jump pi-reader__return"
      data-testid="timeline-jump"
      type="button"
      onClick={onClick}
    >
      <span aria-hidden="true">↓</span>
      <span>{children}</span>
    </button>
  );
}

function TranscriptSkeleton() {
  const { t } = useTranslation();

  return (
    <div className="transcript-skeleton" data-testid="transcript-skeleton" aria-hidden="true">
      <div className="transcript-skeleton__row transcript-skeleton__row--user">
        <span className="skeleton-line" style={{ width: "42%" }} />
      </div>
      <div className="transcript-skeleton__row">
        <span className="skeleton-line" style={{ width: "88%" }} />
        <span className="skeleton-line" style={{ width: "94%" }} />
        <span className="skeleton-line" style={{ width: "66%" }} />
      </div>
      <div className="transcript-skeleton__row transcript-skeleton__row--tool">
        <span className="skeleton-line skeleton-line--tool" style={{ width: "38%" }} />
      </div>
      <div className="transcript-skeleton__row">
        <span className="skeleton-line" style={{ width: "80%" }} />
        <span className="skeleton-line" style={{ width: "72%" }} />
      </div>
      <span className="sr-only">{t("local.copy043")}</span>
    </div>
  );
}

function TranscriptHydrateError({
  retrying,
  onRetry,
}: {
  readonly retrying: boolean;
  readonly onRetry?: () => void;
}) {
  const { t } = useTranslation();

  return (
    <div className="transcript-hydrate-error" data-testid="transcript-hydrate-error">
      <h2>{t("local.copy044")}</h2>
      <p>{t("local.copy045")}</p>
      <div className="transcript-hydrate-error__actions">
        <button
          className="button button--primary"
          data-testid="hydrate-retry"
          type="button"
          disabled={retrying || !onRetry}
          onClick={onRetry}
        >
          {retrying ? t("activity.retrying") : t("local.copy193")}
        </button>
      </div>
    </div>
  );
}

function TranscriptEmptyState() {
  const { t } = useTranslation();

  return (
    <div className="transcript-empty" data-testid="transcript-empty">
      <span className="transcript-empty__glyph" aria-hidden="true">
        <SparkIcon />
      </span>
      <p className="transcript-empty__title">{t("local.copy046")}</p>
      <p className="transcript-empty__hint">{t("local.copy047")}</p>
    </div>
  );
}

interface MeasuredTimelineItemProps {
  readonly item: DisplayTimelineItem;
  readonly className?: string;
  /** Space above the row: its layout top less the previous row's bottom. */
  readonly offset: number;
  readonly height: number;
  readonly onHeightChange: (id: string, height: number, generation: number) => void;
  readonly generation: number;
  readonly expandedToolCallIds: ReadonlySet<string>;
  readonly onToggleToolCall: (callId: string) => void;
  readonly onToggleToolGroup: (id: string, expanded: boolean) => void;
  readonly onToggleTurn: (id: string, expanded: boolean) => void;
  readonly onNavigateHeading: (element: HTMLElement) => void;
  readonly onViewFileInDiff?: (path: string) => void;
  readonly onOpenTurnChange?: OpenTurnChange;
  readonly sourceMessageIndex?: number;
  readonly onForkFromMessage?: (messageIndex: number, preview?: string) => void;
  readonly onOpenWorkspaceFileLine?: (target: WorkspaceFileLine) => void;
  readonly onExtensionAction?: RunExtensionAction;
  readonly scheduledOrigin?: ScheduledTaskOrigin;
  readonly workspacePath?: string;
  readonly annotationMarkers: readonly AnnotationMarker[];
  readonly onOpenAnnotation: OpenAnnotation;
}

function MeasuredTimelineItemBase({
  item,
  className,
  offset,
  height,
  onHeightChange,
  generation,
  expandedToolCallIds,
  onToggleToolCall,
  onToggleToolGroup,
  onToggleTurn,
  onNavigateHeading,
  onViewFileInDiff,
  onOpenTurnChange,
  sourceMessageIndex,
  onForkFromMessage,
  onOpenWorkspaceFileLine,
  onExtensionAction,
  scheduledOrigin,
  workspacePath,
  annotationMarkers,
  onOpenAnnotation,
}: MeasuredTimelineItemProps) {
  const rowRef = useRef<HTMLDivElement | null>(null);

  useLayoutEffect(() => {
    const element = rowRef.current;
    if (!element) {
      return undefined;
    }

    const measure = () => {
      onHeightChange(item.id, element.getBoundingClientRect().height, generation);
    };

    measure();
    const resizeObserver = new ResizeObserver(() => {
      measure();
    });
    resizeObserver.observe(element);

    return () => {
      resizeObserver.disconnect();
    };
  }, [item, onHeightChange, generation]);

  // The row keeps its laid-out height in normal flow (see timeline.css); the content inside
  // is what gets measured, and may outgrow the row until its new height is laid out.
  return (
    <div
      className={className}
      data-message-id={item.id}
      data-entry-kind={item.kind}
      data-source-message-id={item.kind === "message" ? item.sourceMessageId : undefined}
      style={{ marginTop: offset, height }}
    >
      <div className="timeline__virtual-row-content" ref={rowRef}>
        <TimelineItem
          item={item}
          expandedToolCallIds={expandedToolCallIds}
          onToggleToolCall={onToggleToolCall}
          onToggleToolGroup={onToggleToolGroup}
          onToggleTurn={onToggleTurn}
          onNavigateHeading={onNavigateHeading}
          onViewFileInDiff={onViewFileInDiff}
          onOpenTurnChange={onOpenTurnChange}
          sourceMessageIndex={sourceMessageIndex}
          onForkFromMessage={onForkFromMessage}
          onOpenWorkspaceFileLine={onOpenWorkspaceFileLine}
          onExtensionAction={onExtensionAction}
          scheduledOrigin={scheduledOrigin}
          workspacePath={workspacePath}
          annotationMarkers={annotationMarkers}
          onOpenAnnotation={onOpenAnnotation}
        />
      </div>
    </div>
  );
}

// The transcript array is rebuilt with fresh item objects on every session
// update, so reference equality on `item` would re-render all rows each
// streaming tick — on long threads (virtualization off) that means re-running
// every row several times per second, which saturates the renderer. Compare
// items structurally by the fields that actually affect their rendering.
function isSameDisplayItem(a: DisplayTimelineItem, b: DisplayTimelineItem): boolean {
  if (a === b) {
    return true;
  }
  if (a.kind !== b.kind || a.id !== b.id) {
    return false;
  }
  if (a.kind === "message" && b.kind === "message") {
    return (
      a.role === b.role &&
      a.text === b.text &&
      a.createdAt === b.createdAt &&
      a.attachments === b.attachments &&
      a.sourceMessageId === b.sourceMessageId &&
      a.turnUsage?.durationMs === b.turnUsage?.durationMs &&
      a.turnUsage?.tokens?.input === b.turnUsage?.tokens?.input &&
      a.turnUsage?.tokens?.output === b.turnUsage?.tokens?.output &&
      a.turnUsage?.tokens?.cacheRead === b.turnUsage?.tokens?.cacheRead &&
      a.turnUsage?.tokens?.cacheWrite === b.turnUsage?.tokens?.cacheWrite
    );
  }
  if (a.kind === "tool" && b.kind === "tool") {
    // input/output are rebuilt objects on every transcript update, so identity
    // comparison would re-render every tool row per streaming tick. All visible
    // transitions (result arrival, failure) flip status and/or the derived
    // label/detail/metadata strings, so compare those instead.
    return (
      a.status === b.status &&
      a.toolName === b.toolName &&
      a.label === b.label &&
      a.detail === b.detail &&
      a.metadata === b.metadata
    );
  }
  if (a.kind === "activity" && b.kind === "activity") {
    return (
      a.label === b.label && a.detail === b.detail && a.metadata === b.metadata && a.tone === b.tone
    );
  }
  if (a.kind === "summary" && b.kind === "summary") {
    return a.label === b.label && a.metadata === b.metadata && a.presentation === b.presentation;
  }
  if (a.kind === "turn-marker" && b.kind === "turn-marker") {
    return (
      a.hasProcess === b.hasProcess &&
      a.expanded === b.expanded &&
      a.forcedOpen === b.forcedOpen &&
      a.durationMs === b.durationMs &&
      a.tokens?.input === b.tokens?.input &&
      a.tokens?.output === b.tokens?.output &&
      a.tokens?.cacheRead === b.tokens?.cacheRead &&
      a.tokens?.cacheWrite === b.tokens?.cacheWrite
    );
  }
  if (a.kind === "tool-group" && b.kind === "tool-group") {
    return (
      a.count === b.count &&
      a.running === b.running &&
      a.failed === b.failed &&
      a.expanded === b.expanded &&
      a.forcedOpen === b.forcedOpen
    );
  }
  if (a.kind === "compaction-notice" && b.kind === "compaction-notice") {
    return a.state === b.state;
  }
  if (a.kind === "working" && b.kind === "working") {
    // The line ticks its own elapsed time, so only a new run start redraws it.
    return a.startedAt === b.startedAt;
  }
  if (a.kind === "turn-changes" && b.kind === "turn-changes") {
    // A card's id is its checkpoint, and a captured turn's files never change.
    return true;
  }
  if ((a.kind === "card" || a.kind === "custom") && a.kind === b.kind) {
    return sameRowContent(a, b);
  }
  return false;
}

function rowBottom(row: TimelineRow | undefined): number {
  return row ? row.top + row.height : 0;
}

function areMeasuredTimelineItemPropsEqual(
  prev: MeasuredTimelineItemProps,
  next: MeasuredTimelineItemProps,
): boolean {
  return (
    isSameDisplayItem(prev.item, next.item) &&
    prev.className === next.className &&
    prev.offset === next.offset &&
    prev.height === next.height &&
    prev.generation === next.generation &&
    prev.onHeightChange === next.onHeightChange &&
    prev.expandedToolCallIds === next.expandedToolCallIds &&
    prev.onToggleToolCall === next.onToggleToolCall &&
    prev.onToggleToolGroup === next.onToggleToolGroup &&
    prev.onToggleTurn === next.onToggleTurn &&
    prev.onNavigateHeading === next.onNavigateHeading &&
    prev.onViewFileInDiff === next.onViewFileInDiff &&
    prev.onOpenTurnChange === next.onOpenTurnChange &&
    prev.sourceMessageIndex === next.sourceMessageIndex &&
    prev.onForkFromMessage === next.onForkFromMessage &&
    prev.onOpenWorkspaceFileLine === next.onOpenWorkspaceFileLine &&
    prev.onExtensionAction === next.onExtensionAction &&
    prev.workspacePath === next.workspacePath &&
    prev.annotationMarkers === next.annotationMarkers &&
    prev.onOpenAnnotation === next.onOpenAnnotation &&
    prev.scheduledOrigin?.taskId === next.scheduledOrigin?.taskId
  );
}

const MeasuredTimelineItem = memo(MeasuredTimelineItemBase, areMeasuredTimelineItemPropsEqual);
