import { expect, test } from "@playwright/test";
import type { TimelineTranscriptItem, TimelineToolCall } from "../../contracts/timeline-types";
import { foldTurnProcesses } from "../../src/features/conversation/timeline-tool-groups";
import { buildDisplayTimelineItems } from "../../src/features/conversation/timeline-turns";

const base = Date.parse("2026-09-24T12:00:00.000Z");
const at = (seconds: number) => new Date(base + seconds * 1000).toISOString();

function message(id: string, role: "user" | "assistant", seconds: number): TimelineTranscriptItem {
  return { kind: "message", id, role, text: id, createdAt: at(seconds) };
}

function tool(id: string, seconds: number): TimelineToolCall {
  return {
    kind: "tool",
    id,
    callId: id,
    toolName: "bash",
    status: "success",
    label: id,
    createdAt: at(seconds),
  };
}

const ids = (transcript: readonly TimelineTranscriptItem[], lastTurnRunning = false) =>
  buildDisplayTimelineItems(transcript, { lastTurnRunning }).map((item) => item.id);

test("the marker sits directly above the turn's final assistant reply", () => {
  const transcript = [
    message("u1", "user", 0),
    message("a1", "assistant", 2),
    tool("t1", 5),
    tool("t2", 9),
    message("a2", "assistant", 12),
    message("u2", "user", 20),
    tool("t3", 23),
    message("a3", "assistant", 30),
  ];
  expect(ids(transcript)).toEqual([
    "u1",
    "a1",
    "t1",
    "t2",
    "turn-marker:u1",
    "a2",
    "u2",
    "t3",
    "turn-marker:u2",
    "a3",
  ]);
  const markers = buildDisplayTimelineItems(transcript).filter(
    (item) => item.kind === "turn-marker",
  );
  expect(markers.map((marker) => marker.durationMs)).toEqual([12_000, 10_000]);
});

test("a turn without an assistant reply gets its marker at the end of the turn", () => {
  expect(ids([message("u1", "user", 0), tool("t1", 4), message("u2", "user", 10)])).toEqual([
    "u1",
    "t1",
    "turn-marker:u1",
    "u2",
  ]);
});

test("the running turn has no marker until it finishes", () => {
  const transcript = [
    message("u1", "user", 0),
    message("a1", "assistant", 5),
    message("u2", "user", 10),
    message("a2", "assistant", 15),
  ];
  expect(ids(transcript, true)).toEqual([
    "u1",
    "turn-marker:u1",
    "a1",
    "u2",
    "a2",
    "working-indicator",
  ]);
  expect(ids(transcript, false)).toEqual([
    "u1",
    "turn-marker:u1",
    "a1",
    "u2",
    "turn-marker:u2",
    "a2",
  ]);
});

test("turns shorter than a second get no marker", () => {
  expect(ids([message("u1", "user", 0), message("a1", "assistant", 0.5)])).toEqual(["u1", "a1"]);
});

test("an extension message or card posted after the run neither stretches the marker nor moves it", () => {
  const custom = (id: string, seconds: number): TranscriptMessage => ({
    kind: "custom",
    id,
    customType: "ci-status",
    text: id,
    createdAt: at(seconds),
  });
  const transcript = [
    message("u1", "user", 0),
    message("a1", "assistant", 2),
    custom("steered", 3),
    message("a2", "assistant", 6),
    custom("late-ci-report", 600),
    {
      kind: "card",
      id: "late-ci-card",
      createdAt: at(900),
      card: { title: "CI passed", tone: "success", rows: [], actions: [] },
    },
  ];
  expect(ids(transcript)).toEqual([
    "u1",
    "a1",
    "steered",
    "turn-marker:u1",
    "a2",
    "late-ci-report",
    "late-ci-card",
  ]);
  const marker = buildDisplayTimelineItems(transcript).find((item) => item.kind === "turn-marker");
  expect(marker?.durationMs).toBe(6_000);
});

test("a keyed card updated long after its turn does not stretch that turn's marker", () => {
  const transcript: TranscriptMessage[] = [
    message("u1", "user", 0),
    {
      kind: "card",
      id: "card:ci",
      // The card's latest write, an hour and a half after the turn ended.
      createdAt: at(5_400),
      card: { key: "ci", title: "CI passed", tone: "success", rows: [], actions: [] },
    },
    message("a1", "assistant", 60),
  ];
  const marker = buildDisplayTimelineItems(transcript).find((item) => item.kind === "turn-marker");
  expect(marker?.durationMs).toBe(60_000);
});

test("the working line follows the running turn's newest row and carries the run start", () => {
  const transcript = [message("u1", "user", 0), message("a1", "assistant", 2), tool("t1", 5)];
  const items = buildDisplayTimelineItems(transcript, {
    lastTurnRunning: true,
    runningSince: at(1),
  });
  expect(items.map((item) => item.id)).toEqual(["u1", "a1", "t1", "working-indicator"]);
  expect(items.at(-1)).toEqual({ kind: "working", id: "working-indicator", startedAt: at(1) });

  const grown = buildDisplayTimelineItems([...transcript, tool("t2", 8)], {
    lastTurnRunning: true,
  });
  expect(grown.map((item) => item.id)).toEqual(["u1", "a1", "t1", "t2", "working-indicator"]);
  expect(ids(transcript)).not.toContain("working-indicator");
});

test("a prompt groups actual usage across tool-only and final model calls", () => {
  const rows = buildDisplayTimelineItems([
    { kind: "message", id: "prompt", role: "user", text: "Start", createdAt: at(0) },
    {
      kind: "model-usage",
      id: "call-1",
      createdAt: at(0),
      durationMs: 2000,
      tokens: { input: 30, output: 3, cacheRead: 60, cacheWrite: 2 },
    },
    tool("bash", 2),
    { kind: "message", id: "answer", role: "assistant", text: "Done", createdAt: at(4) },
    {
      kind: "model-usage",
      id: "call-2",
      createdAt: at(4),
      durationMs: 3500,
      tokens: { input: 40, output: 7, cacheRead: 80, cacheWrite: 0 },
    },
  ]);
  expect(rows.map(({ id }) => id)).toEqual(["prompt", "bash", "turn-marker:prompt", "answer"]);
  expect(rows[2]).toMatchObject({
    durationMs: 7500,
    tokens: { input: 70, output: 10, cacheRead: 140, cacheWrite: 2 },
  });
  const folded = foldTurnProcesses(rows, new Map(), false);
  expect(folded.at(-1)).toMatchObject({
    id: "answer",
    turnUsage: {
      durationMs: 7500,
      tokens: { input: 70, output: 10, cacheRead: 140, cacheWrite: 2 },
    },
  });
});

test("folds a completed turn as one disclosure and preserves the final answer", () => {
  const transcript = [
    message("u", "user", 0),
    message("a1", "assistant", 2),
    tool("t1", 5),
    message("a2", "assistant", 12),
  ];
  const rows = buildDisplayTimelineItems(transcript);
  const closed = foldTurnProcesses(rows, new Map(), false);
  expect(closed.map((row) => row.id)).toEqual(["u", "turn-marker:u", "a2"]);
  expect(closed[1]).toMatchObject({ hasProcess: true, expanded: false, durationMs: 12000 });
  const open = foldTurnProcesses(rows, new Map([["turn-marker:u", true]]), false);
  expect(open.map((row) => row.id)).toEqual(["u", "turn-marker:u", "a1", "t1", "a2"]);
  expect(foldTurnProcesses(rows, new Map(), true).map((row) => row.id)).toEqual(
    open.map((row) => row.id),
  );
});

test("keeps a running turn visible until a final response exists", () => {
  const rows = buildDisplayTimelineItems([message("u", "user", 0), tool("t1", 1)], {
    lastTurnRunning: true,
  });
  expect(foldTurnProcesses(rows, new Map(), false).map((row) => row.id)).toEqual([
    "u",
    "t1",
    "working-indicator",
  ]);
});
