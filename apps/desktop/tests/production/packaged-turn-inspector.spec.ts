import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { LOCALE_STORAGE_KEY } from "../../src/i18n/preference";
import { expect, test } from "@playwright/test";
import {
  createNamedThread,
  launchPackagedDesktop,
  makeUserDataDir,
  makeWorkspace,
  seedAgentDir,
  selectSession,
  waitForWorkspaceByPath,
  writeProjectExtension,
} from "../helpers/electron-app";

const provider = "owned-preview";
const model = "preview";
const title = "桌面发布检查";
const extension = `
import { createAssistantMessageEventStream } from "@earendil-works/pi-ai";

export default function fixture(pi) {
  pi.registerProvider("${provider}", {
    baseUrl: "http://127.0.0.1:9",
    apiKey: "fixture-only",
    api: "${provider}",
    models: [{ id: "${model}", name: "Pi Preview", reasoning: false, input: ["text"], cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0}, contextWindow: 128000, maxTokens: 4096 }],
    streamSimple(model) {
      const stream = createAssistantMessageEventStream();
      const text = "## 发布工作台\\n\\n界面和会话已准备就绪。\\n\\n[打开交付说明](workspace-notes.md)\\n\\n| 检查 | 结果 |\\n| --- | --- |\\n| 会话切换 | 通过 |\\n| Markdown | 通过 |";
      const message = {
        role: "assistant", content: [{type: "text", text}], api: model.api,
        provider: model.provider, model: model.id,
        usage: {input: 840, output: 90, cacheRead: 12, cacheWrite: 4, totalTokens: 946,
          cost: {input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0}},
        stopReason: "stop", timestamp: Date.now(),
      };
      setTimeout(() => {
        stream.push({ type: "start", partial: {...message, content: []} });
        stream.push({ type: "text_delta", contentIndex: 0, delta: text, partial: message });
        stream.push({ type: "done", reason: "stop", message });
      }, 1050);
      return stream;
    },
  });
}
`;

test("packaged desktop shows measured turn usage and restored conversation", async ({}, testInfo) => {
  const userDataDir = await makeUserDataDir();
  const agentDir = join(userDataDir, "agent");
  const workspace = await makeWorkspace("Pi-GUI");
  await seedAgentDir(agentDir, { withOpenAiAuth: false, withDefaultModel: false });
  await writeFile(
    join(agentDir, "settings.json"),
    JSON.stringify({
      defaultProvider: provider,
      defaultModel: model,
      enabledModels: [`${provider}/${model}`],
      compaction: { enabled: false },
      cacheWarming: "off",
    }),
  );
  await writeProjectExtension(workspace, "preview.ts", extension);
  await writeFile(
    join(workspace, "workspace-notes.md"),
    "# Workspace notes\n\n可从文件工作台打开。\n",
  );
  const launch = () =>
    launchPackagedDesktop(userDataDir, {
      agentDir,
      initialWorkspaces: [workspace],
      scrubProviderEnv: true,
      testMode: "background",
    });
  const first = await launch();
  try {
    const page = await first.firstWindow();
    await first.electronApp.evaluate(({ BrowserWindow }) => {
      BrowserWindow.getAllWindows()[0]?.setSize(1584, 992);
    });
    await waitForWorkspaceByPath(page, workspace);
    await createNamedThread(page, "工作区交付清单");
    await page.evaluate(async () => {
      const snapshot = await window.piApp.getState();
      if (!snapshot.selectedWorkspaceId || !snapshot.selectedSessionId)
        throw new Error("Fixture thread missing");
      await window.piApp.setSessionPinned(
        { workspaceId: snapshot.selectedWorkspaceId, sessionId: snapshot.selectedSessionId },
        true,
      );
    });
    await createNamedThread(page, "文件面板交互检查");
    await createNamedThread(page, title);
    const composer = page.getByTestId("composer");
    await composer.fill("检查发布工作台，并列出验证结果。");
    await composer.press("Enter");
    await expect(page.getByRole("heading", { name: "发布工作台" })).toBeVisible();
    const turn = page.getByTestId("timeline-turn-marker");
    const usage = page.locator(".pi-reader__reply-actions .timeline-turn-marker__usage");
    await expect(turn).not.toContainText("946");
    await expect(usage).toContainText("946");
    await usage.locator("summary").click();
    await expect(usage).toContainText("840");
    await usage.locator("summary").click();

    // Exercise the three redesigned surfaces on the installed-artifact executable.
    await page.locator(".pi-library__search").click();
    await expect(page.getByTestId("command-palette-input")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("command-palette")).toHaveCount(0);
    const librarySections = page.locator("[data-library-section]");
    await expect(librarySections.locator("summary")).toHaveText(["Pinned", "Projects", "Recent"]);
    await expect(librarySections.first()).toContainText("工作区交付清单");
    await expect(librarySections.last()).toContainText("文件面板交互检查");
    await page.evaluate((key) => {
      localStorage.setItem(key, "zh-CN");
      window.dispatchEvent(new StorageEvent("storage", { key, newValue: "zh-CN" }));
    }, LOCALE_STORAGE_KEY);
    await expect(page.locator("html")).toHaveAttribute("lang", "zh-CN");
    await page.evaluate(() => window.piApp.setThemeMode("light"));
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.screenshot({ path: testInfo.outputPath("desktop-chat.png") });
    if (!(await page.getByTestId("workbench").isVisible())) {
      await page.getByTestId("toggle-side-panel").click();
    }
    const launcher = page.getByTestId("workbench-chooser");
    if (!(await launcher.isVisible())) await page.getByTestId("workbench-add-tab").click();
    await expect(launcher).toBeVisible();
    await page.evaluate(() => window.piApp.setThemeMode("light"));
    await expect(page.locator("html")).not.toHaveClass(/dark/);
    await page.screenshot({ path: testInfo.outputPath("desktop-light.png") });
    await page.evaluate(() => window.piApp.setThemeMode("dark"));
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.screenshot({ path: testInfo.outputPath("desktop-dark.png") });
    await page.getByTestId("toggle-side-panel").click();
    await page.getByRole("button", { name: "打开交付说明" }).click();
    await expect(page.getByTestId("file-workbench-tab")).toContainText("workspace-notes.md");
    await expect(page.getByTestId("file-workbench-preview")).toContainText("可从文件工作台打开");
    await expect(page.getByTestId("workbench-tab-files")).toHaveAttribute("aria-selected", "true");
  } finally {
    await first.close();
  }
  const second = await launch();
  try {
    const page = await second.firstWindow();
    await waitForWorkspaceByPath(page, workspace);
    await selectSession(page, title);
    await expect(page.getByRole("heading", { name: "发布工作台" })).toBeVisible();
    await expect(
      page.locator(".pi-reader__reply-actions .timeline-turn-marker__usage"),
    ).toContainText("946");
  } finally {
    await second.close();
  }
});

test("performance panel samples only while open and supports both interface languages", async () => {
  const userDataDir = await makeUserDataDir();
  const workspace = await makeWorkspace("performance-preview");
  const harness = await launchPackagedDesktop(userDataDir, {
    initialWorkspaces: [workspace],
    scrubProviderEnv: true,
    testMode: "background",
  });
  try {
    const page = await harness.firstWindow();
    await waitForWorkspaceByPath(page, workspace);
    await page.locator(".pi-library__new").click();
    await expect(page.getByTestId("new-thread-composer")).toBeVisible();
    const button = page.getByRole("button", { name: "Performance", exact: true });
    await expect(button).toHaveAttribute("aria-expanded", "false");
    await button.click();
    const panel = page.getByRole("region", { name: "Performance", exact: true });
    await expect(panel).toContainText("CPU utilization");
    await expect(panel).toContainText("GPU utilization");
    await expect(panel).toContainText("KV cache / session TPS");
    await expect(panel).toContainText("GiB");
    await page.evaluate((key) => {
      localStorage.setItem(key, "zh-CN");
      window.dispatchEvent(new StorageEvent("storage", { key, newValue: "zh-CN" }));
    }, LOCALE_STORAGE_KEY);
    await expect(page.getByRole("region", { name: "性能", exact: true })).toContainText(
      "GPU 使用率",
    );
    await page.keyboard.press("Escape");
    await expect(page.getByRole("region", { name: "性能", exact: true })).toHaveCount(0);
  } finally {
    await harness.close();
  }
});
