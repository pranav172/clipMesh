/**
 * Automated Playwright E2E spec for ClipMesh.
 *
 * Install Playwright to run:
 *   npm --prefix frontend install -D @playwright/test
 *   npx --prefix frontend playwright install chromium
 *   npx --prefix frontend playwright test
 */
import { expect, test } from "@playwright/test";

const APP_URL = process.env.CLIPMESH_URL || "http://localhost:3000";

test("two devices discover, pair, and sync a clipboard message", async ({ browser }) => {
  const ctxA = await browser.newContext();
  const ctxB = await browser.newContext();
  const pageA = await ctxA.newPage();
  const pageB = await ctxB.newPage();

  await pageA.goto(APP_URL);
  await pageB.goto(APP_URL);

  // Device A discovers Device B automatically and initiates pairing
  await expect(pageA.getByText("Available Devices (1)")).toBeVisible({ timeout: 10000 });
  await pageA.getByRole("button", { name: /Connect/i }).first().click();

  // Device B approves pairing with matching 4-digit code
  await expect(pageB.getByRole("dialog")).toBeVisible({ timeout: 5000 });
  await pageB.getByRole("button", { name: "Accept" }).click();

  // Both enter the shared workspace
  await expect(pageA.getByText("Shared Clipboard Stream")).toBeVisible({ timeout: 5000 });
  await expect(pageB.getByText("Shared Clipboard Stream")).toBeVisible({ timeout: 5000 });

  // Send a link from Device A and verify Device B receives it
  const sampleUrl = "https://github.com/example/clipmesh";
  await pageA.locator("#clip-composer").fill(sampleUrl);
  await pageA.getByRole("button", { name: "Send Clip" }).click();

  await expect(pageB.getByText(sampleUrl)).toBeVisible({ timeout: 5000 });

  await ctxA.close();
  await ctxB.close();
});
