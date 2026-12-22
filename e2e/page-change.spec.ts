import { expect, test } from "@playwright/test";
import { trackPageErrors } from "./helpers";

// Test browsers skip the panel between pages, so this one passes for an ordinary browser.
test.beforeEach(({ page }) => page.addInitScript(() => Object.defineProperty(Navigator.prototype, "webdriver", { get: () => false })));

test("a panel drops between pages, waits for the next one, and gets out of the way", async ({ page }) => {
  const errors = trackPageErrors(page);
  await page.goto("/login");
  await page.getByRole("button", { name: "Menu" }).click();
  await page.getByRole("dialog").getByRole("link", { name: "Help & Support" }).click();
  const panel = page.getByTestId("page-change");
  await expect(panel).toBeVisible();
  await expect(panel).toContainText("Help & Support");
  await expect(panel).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1, name: "Help & Support" })).toBeInViewport();
  expect(await page.evaluate(() => window.scrollY)).toBe(0);

  // Between tabs of one place there is no panel.
  await page.getByRole("link", { name: "Cookie Policy" }).first().click();
  await expect(page.getByRole("heading", { level: 1, name: "Cookie Policy" })).toBeVisible();
  await expect(panel).toHaveCount(0);

  await page.goBack();
  await page.goBack();
  await expect(page.getByRole("button", { name: "Sign in" })).toBeVisible();
  await expect(panel).toHaveCount(0);
  expect(errors).toEqual([]);
});

test("nothing drops for someone who asked for less motion", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/login");
  await page.getByRole("link", { name: /go to home|home/i }).first().click();
  await expect(page.getByTestId("page-change")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
});
