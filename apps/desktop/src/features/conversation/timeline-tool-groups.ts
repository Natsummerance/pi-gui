import type { DisplayTimelineItem, TimelineToolCall } from "../../../contracts/timeline-types";
import { toolOutputImages } from "./tool-output-images";

/** Group consecutive tools without hiding errors or image results on first display. */
export function foldToolGroups(
  rows: readonly DisplayTimelineItem[],
  expansion: ReadonlyMap<string, boolean>,
  forcedOpen: boolean,
): readonly DisplayTimelineItem[] {
  const result: DisplayTimelineItem[] = [];
  for (let index = 0; index < rows.length;) {
    const row = rows[index++]!;
    if (row.kind !== "tool" || rows[index]?.kind !== "tool") {
      result.push(row);
      continue;
    }

    const calls: TimelineToolCall[] = [row];
    for (let next = rows[index]; next?.kind === "tool"; next = rows[index]) {
      calls.push(next);
      index += 1;
    }
    const id = `tool-group:${row.id}`;
    const running = calls.filter((call) => call.status === "running").length;
    const failed = calls.filter((call) => call.status === "error").length;
    const startsExpanded =
      failed > 0 || calls.some((call) => toolOutputImages(call.output).length > 0);
    const expanded = forcedOpen || (expansion.get(id) ?? startsExpanded);
    result.push({
      kind: "tool-group",
      id,
      count: calls.length,
      running,
      failed,
      expanded,
      forcedOpen,
    });
    if (expanded) for (const call of calls) result.push(call);
  }
  return result;
}

/** Fold settled intermediate rows while keeping the last assistant response visible. */
export function foldTurnProcesses(
  rows: readonly DisplayTimelineItem[],
  expansion: ReadonlyMap<string, boolean>,
  forcedOpen: boolean,
): readonly DisplayTimelineItem[] {
  const result: DisplayTimelineItem[] = [];
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!;
    if (row.kind !== "message" || row.role !== "user") {
      result.push(row);
      continue;
    }
    result.push(row);
    let end = index + 1;
    while (end < rows.length) {
      const next = rows[end];
      if (next?.kind === "message" && next.role === "user") break;
      end++;
    }
    let markerIndex = -1;
    for (let i = index + 1; i < end; i += 1) {
      const candidate = rows[i];
      if (candidate?.kind === "turn-marker" && candidate.id === `turn-marker:${row.id}`) {
        markerIndex = i;
        break;
      }
    }
    const final = markerIndex >= 0 ? rows[markerIndex + 1] : undefined;
    if (markerIndex < 0 || final?.kind !== "message" || final.role !== "assistant") continue;
    const process = rows.slice(index + 1, markerIndex);
    const marker = rows[markerIndex]!;
    if (marker.kind !== "turn-marker") continue;
    const expanded = forcedOpen || (expansion.get(marker.id) ?? false);
    if (process.length > 0 || marker.durationMs !== undefined) {
      result.push({ ...marker, hasProcess: process.length > 0, expanded, forcedOpen });
    }
    if (expanded) result.push(...process);
    result.push({ ...final, turnUsage: marker });
    index = markerIndex + 1;
  }
  return result;
}
