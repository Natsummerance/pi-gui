import { join } from "node:path";
import { expect, test } from "@playwright/test";
import {
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  seedNamedTextSessionFixture,
  selectSession,
  waitForTimelineLayout,
} from "../helpers/electron-app";

test("turn navigation previews and jumps across virtualized messages without exposing other sessions", async () => {
  const profile = await makeUserDataDir();
  const agentDir = join(profile, "agent");
  const workspace = await makeWorkspace("turn-navigation");
  await seedAgentDir(agentDir);
  const originalAgentDir = process.env.PI_CODING_AGENT_DIR;
  process.env.PI_CODING_AGENT_DIR = agentDir;
  const { SessionManager } = await import("@earendil-works/pi-coding-agent");
  let title = "";
  try {
    const session = SessionManager.create(workspace);
    for (let i = 0; i < 24; i += 1) {
      session.appendMessage({
        role: "user",
        content: `Prompt ${i}`,
        timestamp: Date.now() + i * 2000,
      });
      session.appendMessage({
        role: "assistant",
        content: [{ type: "text", text: `Final response ${i}. ` + "Sample text ".repeat(160) }],
        api: "openai-responses",
        provider: "fixture",
        model: "fixture",
        stopReason: "stop",
        usage: {
          input: 0,
          output: 0,
          cacheRead: 0,
          cacheWrite: 0,
          totalTokens: 0,
          cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
        },
        timestamp: Date.now() + i * 2000 + 1000,
      });
    }
    title = "Navigation fixture";
    session.appendSessionInfo(title);
  } finally {
    if (originalAgentDir === undefined) delete process.env.PI_CODING_AGENT_DIR;
    else process.env.PI_CODING_AGENT_DIR = originalAgentDir;
  }
  await seedNamedTextSessionFixture(agentDir, workspace, {
    title: "Other fixture",
    userText: "Other prompt",
    assistantText: "Other reply",
  });
  const harness = await launchDesktop(profile, {
    agentDir,
    initialWorkspaces: [workspace],
    testMode: "background",
  });
  try {
    const page = await harness.firstWindow();
    await selectSession(page, title);
    const rail = page.getByTestId("turn-navigator");
    const items = rail.getByTestId("turn-nav-item");
    await expect(items).toHaveCount(24);
    const railBox = await rail.boundingBox();
    const paneBox = await page.getByTestId("timeline-pane").boundingBox();
    const transcriptBox = await page.getByTestId("transcript").boundingBox();
    expect(railBox && paneBox && transcriptBox).toBeTruthy();
    expect(railBox!.x - paneBox!.x).toBeLessThan(10);
    expect(railBox!.x + railBox!.width).toBeLessThanOrEqual(transcriptBox!.x);
    expect(await page.locator("[data-message-id]").count()).toBeLessThan(48);
    await items.first().focus();
    await expect(page.locator(".turn-navigator__preview")).toContainText("Prompt 0");
    await expect(page.locator(".turn-navigator__preview")).toContainText("Final response 0");
    const previewBox = await page.locator(".turn-navigator__preview").boundingBox();
    const firstMarker = await items.first().boundingBox();
    expect(previewBox!.x).toBeGreaterThanOrEqual(firstMarker!.x + firstMarker!.width);
    await page.keyboard.press("Enter");
    await waitForTimelineLayout(page);
    await expect(page.getByTestId("transcript")).toContainText("Prompt 0");
    await expect(items.first()).toHaveAttribute("aria-current", "location");
    await items.last().click();
    await waitForTimelineLayout(page);
    await expect(page.getByTestId("transcript")).toContainText("Prompt 23");
    await expect(items.last()).toHaveAttribute("aria-current", "location");
    const pane = page.getByTestId("timeline-pane");
    await pane.hover();
    await page.mouse.wheel(0, -2500);
    await expect(items.last()).not.toHaveAttribute("aria-current", "location");
    await expect(rail.locator('[aria-current="location"]')).toHaveCount(1);
    await items.nth(11).click();
    await waitForTimelineLayout(page);
    await expect(page.getByTestId("transcript")).toContainText("Prompt 11");
    await expect(items.nth(11)).toHaveAttribute("aria-current", "location");
    await selectSession(page, "Other fixture");
    await expect(items).toHaveCount(1);
    await items.first().focus();
    await expect(page.locator(".turn-navigator__preview")).toContainText("Other prompt");
    await expect(page.locator(".turn-navigator__preview")).not.toContainText("Prompt 23");
  } finally {
    await harness.close();
  }
});
