import type { DisplayTimelineItem, TimelineToolCall } from "../../../contracts/timeline-types";
import { toolOutputImages } from "./tool-output-images";

/** Group consecutive tools without hiding errors or image results on first display. */
export function foldToolGroups(
  rows: readonly DisplayTimelineItem[],
  expansion: ReadonlyMap<string, boolean>,
  forcedOpen: boolean,
): readonly DisplayTimelineItem[] {
  const result: DisplayTimelineItem[] = [];
  for (let index = 0; index < rows.length; ) {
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
    const startsExpanded = failed > 0 || calls.some((call) => toolOutputImages(call.output).length > 0);
    const expanded = forcedOpen || (expansion.get(id) ?? startsExpanded);
    result.push({ kind: "tool-group", id, count: calls.length, running, failed, expanded, forcedOpen });
    if (expanded) for (const call of calls) result.push(call);
  }
  return result;
}
