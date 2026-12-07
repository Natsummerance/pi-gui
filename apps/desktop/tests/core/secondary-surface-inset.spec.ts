import { expect, test } from "@playwright/test";
import { launchDesktop, makeUserDataDir, makeWorkspace } from "../helpers/electron-app";

test("activity dock opens secondary views and restores the project library", async () => {
  const userDataDir = await makeUserDataDir();
  const workspacePath = await makeWorkspace("secondary-surface-inset-workspace");
  const harness = await launchDesktop(userDataDir, {
    initialWorkspaces: [workspacePath],
    testMode: "background",
  });

  try {
    const window = await harness.firstWindow();
    const createThread = window
      .locator(".pi-library")
      .getByRole("button", { name: "New thread", exact: true });
    await expect(createThread).toBeVisible();

    for (const view of ["Settings", "Skills", "Extensions"] as const) {
      await window.getByRole("button", { name: view, exact: true }).click();
      const back = window.getByRole("button", { name: "Back to app", exact: true });
      await expect(back).toBeVisible();
      const box = await back.boundingBox();
      expect(box?.y).toBeGreaterThan(20);
      await back.focus();
      await window.keyboard.press("Enter");
      await expect(createThread).toBeVisible();
    }
  } finally {
    await harness.close();
  }
});
