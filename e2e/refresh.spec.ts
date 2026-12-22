import { expect, test } from "@playwright/test";
import { trackPageErrors } from "./helpers";

test.describe("home, start and public pages after the 2026-12 refresh", () => {
  for (const width of [360, 390, 768, 1440]) {
    test(`no sideways scroll at ${width} px`, async ({ page }) => {
      const errors = trackPageErrors(page);
      await page.setViewportSize({ width, height: 800 });
      for (const path of ["/", "/start", "/support", "/privacy", "/no-such-page", "/login"]) {
        await page.goto(path);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), path).toBeLessThanOrEqual(0);
      }
      expect(errors).toEqual([]);
    });
  }

  test("the bird switcher works from the keyboard", async ({ page }) => {
    await page.goto("/");
    const birds = page.locator("#birds");
    await birds.getByRole("tab", { name: "Broiler" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(birds.getByRole("tab", { name: "Layers in cages" })).toHaveAttribute("aria-selected", "true");
    await expect(birds.getByRole("heading", { level: 3, name: "Layers in cages" })).toBeVisible();
  });

  test("a farm part opens that part of the demo farm, under its photo", async ({ page }) => {
    await page.goto("/");
    await page.locator("#parts").getByRole("link", { name: /^Water/ }).click();
    await expect(page).toHaveURL(/\/demo\/water$/);
    await expect(page.getByRole("heading", { level: 1, name: "Water" })).toBeVisible();
  });

  test("the home page says who receives a question to the AI", async ({ page }) => {
    await page.goto("/");
    await expect(page.locator("#ai")).toContainText("Groq or NVIDIA");
  });

  test("people who ask for less motion get the still picture, and the 3D code is not downloaded", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const scripts: string[] = [];
    page.on("request", (request) => scripts.push(request.url()));
    await page.goto("/");
    await expect(page.getByTestId("dawn-still")).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(scripts.filter((url) => /DawnScene|three-core/.test(url))).toEqual([]);
  });

  test("the privacy policy marks the part being read", async ({ page }) => {
    await page.goto("/privacy");
    const index = page.getByRole("navigation", { name: "On this page" });
    await index.getByRole("link").nth(3).click();
    await expect(index.locator('[aria-current="location"]')).toHaveCount(1);
    await expect(index.getByRole("link").nth(3)).toHaveAttribute("aria-current", "location");
  });
});
