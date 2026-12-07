import { expect, test } from "@playwright/test";
import {
  createNamedThread,
  launchDesktop,
  makeUserDataDir,
  makeWorkspace,
} from "../helpers/electron-app";
import { LOCALE_STORAGE_KEY } from "../../src/i18n/preference";

test("thread actions update in Chinese and English across header and sidebar", async () => {
  const data = await makeUserDataDir();
  const workspace = await makeWorkspace("localized-thread-actions");
  const app = await launchDesktop(data, { initialWorkspaces: [workspace], testMode: "background" });
  try {
    const page = await app.firstWindow();
    await createNamedThread(page, "Local test thread");
    const language = async (locale: string) => {
      await page.evaluate(
        ({ key, locale }) => {
          localStorage.setItem(key, locale);
          window.dispatchEvent(new StorageEvent("storage", { key, newValue: locale }));
        },
        { key: LOCALE_STORAGE_KEY, locale },
      );
      await expect(page.locator("html")).toHaveAttribute("lang", locale);
    };
    await language("zh-CN");
    await page.getByTestId("thread-header-menu").click();
    const header = page.locator(".chat-header__menu");
    await expect(header.locator('[data-thread-action="rename-thread"]')).toContainText(
      "重命名会话",
    );
    await expect(header.locator('[data-thread-action="pin-thread"]')).toHaveText("置顶会话");
    await expect(header.locator('[data-thread-action="archive-thread"]')).toContainText("归档会话");
    await expect(header.locator('[data-thread-action="copy-session-id"]')).toHaveText(
      "复制会话 ID",
    );
    await page.keyboard.press("Escape");
    await page.keyboard.press(process.platform === "darwin" ? "Meta+k" : "Control+k");
    const palette = page.getByTestId("command-palette");
    await expect(palette).toBeVisible();
    await expect(palette).toContainText("新建会话");
    await expect(palette).toContainText("归档会话");
    await page.getByTestId("command-palette-input").fill("归档会话");
    await expect(palette).toContainText("归档会话");
    await page.keyboard.press("Escape");
    const row = page.locator(".session-row", { hasText: "Local test thread" }).first();
    await row.click({ button: "right" });
    const sidebar = page.locator(".workspace-menu:visible");
    await expect(sidebar.locator('[data-thread-action="rename-thread"]')).toContainText(
      "重命名会话",
    );
    await page.keyboard.press("Escape");
    await language("en");
    await page.getByTestId("thread-header-menu").click();
    await expect(
      page.locator('.chat-header__menu [data-thread-action="rename-thread"]'),
    ).toContainText("Rename thread");
    await expect(
      page.locator('.chat-header__menu [data-thread-action="copy-session-id"]'),
    ).toHaveText("Copy session ID");
  } finally {
    await app.close();
  }
});
