import { expect, test } from "@playwright/test";
import { trackPageErrors } from "./helpers";

test.describe("interaction layer", () => {
  test("command palette opens with Ctrl+K and navigates", async ({ page }) => {
    const errors = trackPageErrors(page);
    await page.goto("/");

    await page.keyboard.press("Control+k");
    const input = page.getByPlaceholder(/Search pages and actions/i);
    await expect(input).toBeFocused();

    await input.fill("support");
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/support/);
    expect(errors).toEqual([]);
  });

  test("palette is reachable from the menu without a keyboard shortcut", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "Menu" }).click();
    await page.getByRole("menuitem", { name: /Search pages and actions/i }).click();
    await expect(page.getByPlaceholder(/Search pages and actions/i)).toBeVisible();
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("nothing is hidden, the loading screen stays away, and the palette still works", async ({ page }) => {
    // Even asked for in the address, the loading screen does not play.
    await page.goto("/?intro");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByTestId("intro")).toHaveCount(0);
    await expect.poll(() => page.locator("#faq").evaluate((el) => Number(getComputedStyle(el.querySelector("h2")!).opacity))).toBe(1);
    await page.keyboard.press("Control+k");
    await expect(page.getByPlaceholder(/Search pages and actions/i)).toBeVisible();
  });
});
