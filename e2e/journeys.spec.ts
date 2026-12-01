import { expect, test, type Page } from "@playwright/test";
import { signUp, trackPageErrors } from "./helpers";

// The journeys added in the launch phases (docs/superpowers/plans/2026-11-28-roadmap-phases-3-7.md), at the
// narrowest phone width the plan targets (360 px) and on a laptop.

async function noSidewaysScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, "page is wider than the screen").toBeLessThanOrEqual(1);
}

for (const [label, size] of [
  ["360 px phone", { width: 360, height: 780 }],
  ["laptop", { width: 1366, height: 820 }],
] as const) {
  test.describe(`on a ${label}`, () => {
    test.use({ viewport: size });

    test("a visitor opens the demo farm from the landing page without an account", async ({ page }) => {
      const errors = trackPageErrors(page);
      await page.goto("/");
      await page.getByRole("link", { name: "Try the demo farm" }).first().click();
      await expect(page).toHaveURL(/\/demo\/money\/cost/);
      await expect(page.getByText(/Demo farm near Nagpur/)).toBeVisible({ timeout: 30_000 });
      await expect(page.getByText("Nagpur, Maharashtra").first()).toBeVisible();
      // The demo never writes the visitor's own draft.
      expect(await page.evaluate(() => window.localStorage.getItem("farm.draft.v2"))).toBeNull();
      await noSidewaysScroll(page);
      expect(errors).toEqual([]);
    });

    test("a signed-in grower downloads their data and then deletes the account", async ({ page }) => {
      const errors = trackPageErrors(page);
      await signUp(page);
      await page.goto("/account");
      await expect(page.getByRole("heading", { name: "Your data" })).toBeVisible();
      await noSidewaysScroll(page);

      const download = page.waitForEvent("download");
      await page.getByRole("button", { name: "Download my data" }).click();
      const file = await download;
      expect(file.suggestedFilename()).toMatch(/^kukkut-my-data-\d{4}-\d{2}-\d{2}\.json$/);

      await page.getByRole("button", { name: "Delete my account" }).click();
      const confirm = page.getByRole("button", { name: "Delete for good" });
      await expect(confirm).toBeDisabled();
      await page.getByLabel("Type DELETE to confirm").fill("DELETE");
      await confirm.click();
      await expect(page).toHaveURL(/\/$/, { timeout: 15_000 });
      await expect(page.getByText("Your account has been deleted.")).toBeVisible();
      // Signed out: the account page now asks for a sign-in.
      await page.goto("/account");
      await expect(page).toHaveURL(/\/login/);
      expect(errors).toEqual([]);
    });
  });
}
