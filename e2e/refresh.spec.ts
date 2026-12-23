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

  test("the questions to the AI work from the keyboard", async ({ page }) => {
    await page.goto("/");
    const ask = page.locator("#ai").getByRole("button", { name: "What if I keep 5,000 birds?" });
    await ask.focus();
    await page.keyboard.press("Enter");
    await expect(ask).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator("#ai").getByRole("heading", { name: "What-if answers" })).toBeVisible();
  });

  test("the loading screen counts up, then leaves the page ready to use", async ({ page }) => {
    const errors = trackPageErrors(page);
    await page.goto("/?intro", { waitUntil: "commit" });
    const intro = page.getByTestId("intro");
    await expect(intro).toBeVisible();
    await expect(intro).toHaveCount(0, { timeout: 15_000 });
    await page.getByRole("link", { name: "Plan my farm" }).first().click();
    await expect(page).toHaveURL(/\/login$/);
    // Moving between pages does not bring it back.
    await page.goBack();
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(intro).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("Escape skips the loading screen", async ({ page }) => {
    await page.goto("/?intro", { waitUntil: "commit" });
    await expect(page.getByTestId("intro")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("intro")).toHaveAttribute("data-closing", "true", { timeout: 1000 });
  });

  test("a farm part opens that part of the demo farm, under its photo", async ({ page }) => {
    await page.goto("/");
    await page.locator("#parts").getByRole("link", { name: /^Water/ }).click();
    await expect(page).toHaveURL(/\/demo\/water$/);
    await expect(page.getByTestId("part-editor")).toHaveAttribute("data-part", "water");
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
    await expect(page.getByRole("img", { name: /Picture of an open-sided poultry shed/ }).first()).toBeVisible();
    await page.waitForLoadState("networkidle");
    expect(scripts.filter((url) => /HomeFarm3D|SceneCanvas|deps\/three|three-core/.test(url))).toEqual([]);
  });

  test("the privacy policy marks the part being read", async ({ page }) => {
    await page.goto("/privacy");
    const index = page.getByRole("navigation", { name: "On this page" });
    await index.getByRole("link").nth(3).click();
    await expect(index.locator('[aria-current="location"]')).toHaveCount(1);
    await expect(index.getByRole("link").nth(3)).toHaveAttribute("aria-current", "location");
  });
});
