import type {
  SessionTranscriptCard,
  SessionTranscriptCustomMessage,
  SessionTranscriptMessage,
  SessionTranscriptModelUsage,
  SessionTokenCounts,
  SessionTranscriptPin,
  SessionTranscriptRole,
} from "@pi-gui/session-driver";
import type { TurnChangeSummary } from "./review";

export type SessionRole = SessionTranscriptRole;
export type TimelineTone = "neutral" | "success" | "warning" | "error";
export type TimelineToolStatus = "running" | "success" | "error";
export type TimelineSummaryPresentation = "inline" | "divider";

export interface TimelineActivity {
  readonly kind: "activity";
  readonly id: string;
  readonly createdAt: string;
  readonly label: string;
  readonly detail?: string;
  readonly metadata?: string;
  readonly tone?: TimelineTone;
}

export interface TimelineToolCall {
  readonly kind: "tool";
  readonly id: string;
  readonly callId: string;
  readonly toolName: string;
  readonly status: TimelineToolStatus;
  readonly label: string;
  readonly detail?: string;
  readonly metadata?: string;
  readonly createdAt: string;
  readonly input?: unknown;
  readonly output?: unknown;
}

export interface TimelineSummary {
  readonly kind: "summary";
  readonly id: string;
  readonly createdAt: string;
  readonly label: string;
  readonly metadata?: string;
  readonly presentation: TimelineSummaryPresentation;
}

export type TranscriptMessage =
  | SessionTranscriptModelUsage
  | SessionTranscriptMessage
  | SessionTranscriptCustomMessage
  | SessionTranscriptCard
  | SessionTranscriptPin
  | TimelineActivity
  | TimelineToolCall
  | TimelineSummary;

/**
 * What the conversation timeline draws: the transcript without its pins, which show above the
 * composer. The renderer splits them off once, so a pin reaching the timeline fails typecheck.
 */
export type TimelineTranscriptItem = Exclude<TranscriptMessage, SessionTranscriptPin>;

/**
 * A derived, view-only marker inserted between turns to show how long the agent
 * worked on the preceding user prompt. Never persisted or produced by the store;
 * the timeline computes it from real message/tool timestamps at render time, so
 * it is kept out of {@link TranscriptMessage} to avoid leaking into store code.
 */
export interface TimelineTurnMarker {
  readonly kind: "turn-marker";
  readonly id: string;
  readonly durationMs?: number;
  readonly tokens?: SessionTokenCounts;
  readonly hasProcess?: boolean;
  readonly expanded?: boolean;
  readonly forcedOpen?: boolean;
}

/** A derived, view-only card listing the files one captured turn changed, placed after that turn. */
export interface TimelineTurnChanges {
  readonly kind: "turn-changes";
  readonly id: string;
  readonly turn: TurnChangeSummary;
}

/**
 * A derived, view-only "Working" line kept at the bottom of the turn that is still running, so
 * it stays under the latest tool row or reply text. `startedAt` is when the run began.
 */
export interface TimelineWorkingIndicator {
  readonly kind: "working";
  readonly id: "working-indicator";
  readonly startedAt?: string;
}

/** A renderer-only divider for adjacent calls. The calls retain their own row identities. */
export interface TimelineToolGroup {
  readonly kind: "tool-group";
  readonly id: string;
  readonly count: number;
  readonly running: number;
  readonly failed: number;
  readonly expanded: boolean;
  readonly forcedOpen: boolean;
}

export interface TimelineCompactionNotice {
  readonly kind: "compaction-notice";
  readonly id: "compaction-notice";
  readonly state: "running" | "completed" | "failed" | "cancelled";
}

export type DisplayTimelineItem =
  | Exclude<TimelineTranscriptItem, SessionTranscriptModelUsage | SessionTranscriptMessage>
  | (SessionTranscriptMessage & { readonly turnUsage?: TimelineTurnMarker })
  | TimelineTurnMarker
  | TimelineTurnChanges
  | TimelineWorkingIndicator
  | TimelineToolGroup
  | TimelineCompactionNotice;
