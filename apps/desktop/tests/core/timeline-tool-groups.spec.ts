import { expect, test } from "@playwright/test";
import {
  createNamedThread,
  desktopShortcut,
  emitTestSessionEvent,
  getDesktopState,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  waitForTimelineLayout,
  waitForWorkspaceByPath,
} from "../helpers/electron-app";

test("collapses adjacent tools and reveals their original rows for inspection and search", async () => {
  const profile = await makeUserDataDir();
  const workspace = await makeWorkspace("folded-tools");
  const harness = await launchDesktop(profile, {
    initialWorkspaces: [workspace],
    testMode: "background",
  });
  try {
    const page = await harness.firstWindow();
    await waitForWorkspaceByPath(page, workspace);
    await createNamedThread(page, "Tool activity");
    const state = await getDesktopState(page);
    const sessionRef = {
      workspaceId: state.selectedWorkspaceId!,
      sessionId: state.selectedSessionId!,
    };
    const timestamp = new Date().toISOString();
    for (const callId of ["first", "second"]) {
      await emitTestSessionEvent(harness, {
        type: "toolStarted",
        sessionRef,
        timestamp,
        toolName: "read",
        callId,
        input: { path: `${callId}-fixture.txt` },
      });
      await emitTestSessionEvent(harness, {
        type: "toolFinished",
        sessionRef,
        timestamp,
        callId,
        success: true,
        output: callId === "second" ? "A".repeat(25000) + "end marker" : `Contents of ${callId}`,
      });
    }
    const group = page.getByTestId("timeline-tool-group");
    const tool = page.locator(".timeline-tool");
    await expect(group).toContainText("2");
    await expect(group).toHaveAttribute("aria-expanded", "false");
    await expect(tool).toHaveCount(0);
    await waitForTimelineLayout(page);
    await group.press("Enter");
    await expect(group).toHaveAttribute("aria-expanded", "true");
    await expect(tool).toHaveCount(2);
    await waitForTimelineLayout(page);
    await tool.first().locator(".timeline-tool__header").click();
    await expect(tool.first().locator(".timeline-tool__body")).toContainText("Contents of first");
    await waitForTimelineLayout(page);
    await tool.nth(1).locator(".timeline-tool__header").click();
    const longOutput = tool.nth(1);
    await expect(longOutput).toContainText("Output shortened for display");
    await expect(longOutput.locator("pre")).not.toContainText("end marker");
    await longOutput.getByRole("button", { name: "Show full output" }).click();
    await expect(longOutput.locator("pre")).toContainText("end marker");
    await longOutput.getByRole("button", { name: "Show less" }).click();
    await expect(longOutput.locator("pre")).not.toContainText("end marker");
    await waitForTimelineLayout(page);
    await group.click();
    await expect(tool).toHaveCount(0);

    await page.keyboard.press(desktopShortcut("f"));
    const search = page.getByTestId("thread-search-bar").locator("input");
    await search.fill("second-fixture.txt");
    await expect(page.locator("mark.thread-find-active")).toBeVisible();
    await search.fill("missing-fixture-value");
    await expect(page.getByTestId("thread-search-bar").getByRole("status")).toHaveText(
      "No matches",
    );
    await page.getByRole("button", { name: "Clear search" }).click();
    await expect(search).toHaveValue("");
    await expect(search).toBeFocused();
    await search.press("Escape");
    await expect(tool).toHaveCount(0);
  } finally {
    await harness.close();
  }
});

test("collapses a completed turn, opens its work and preserves search access", async () => {
  const { join } = await import("node:path");
  const {
    seedAgentDir,
    seedToolResultTreeSessionFixture,
    selectSession,
    waitForSelectedSessionReady,
  } = await import("../helpers/electron-app");
  const profile = await makeUserDataDir();
  const agentDir = join(profile, "agent");
  const workspace = await makeWorkspace("completed-turn");
  await seedAgentDir(agentDir);
  const fixture = await seedToolResultTreeSessionFixture(agentDir, workspace);
  const harness = await launchDesktop(profile, {
    agentDir,
    initialWorkspaces: [workspace],
    testMode: "background",
  });
  try {
    const page = await harness.firstWindow();
    await selectSession(page, fixture.title);
    await waitForSelectedSessionReady(page, fixture);
    await expect(page.getByTestId("transcript")).toContainText("README inspected.");
    const fold = page.locator(".timeline-turn-marker__toggle");
    await expect(fold).toHaveAttribute("aria-expanded", "false");
    await expect(page.locator(".timeline-tool")).toHaveCount(0);
    await waitForTimelineLayout(page);
    await fold.click();
    await expect(fold).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator(".timeline-tool")).toHaveCount(1);
    await expect(page.getByTestId("transcript")).toContainText("README inspected.");
    await waitForTimelineLayout(page);
    await fold.click();
    await expect(page.locator(".timeline-tool")).toHaveCount(0);
    await page.keyboard.press(desktopShortcut("f"));
    const search = page.getByTestId("thread-search-bar").locator("input");
    await search.fill("Read");
    await expect(page.locator("mark.thread-find-active")).toBeVisible();
    await expect(fold).toHaveAttribute("aria-expanded", "true");
    await search.press("Escape");
    await expect(fold).toHaveAttribute("aria-expanded", "false");
  } finally {
    await harness.close();
  }
});
