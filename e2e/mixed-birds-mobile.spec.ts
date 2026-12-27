import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 360, height: 640 } });

for (const language of ["en", "hi", "mr"]) {
  test(`two kinds of birds fit a small phone (${language})`, async ({ page }) => {
    await page.addInitScript((locale) => window.localStorage.setItem("farm.locale", locale), language);
    await page.goto("/demo/chickens");
    await page.getByTestId("part-editor").getByRole("button", { name: /^\+/ }).first().click();
    await page.locator('header a[href="/demo"]').first().click();
    await expect(page.getByTestId("money-card")).toBeVisible();
    const sheds = page.getByTestId("shed-switch").getByRole("button");
    // Two houses and "Add a house".
    await expect(sheds).toHaveCount(3);
    for (const shed of await sheds.all()) expect((await shed.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    await page.screenshot({ path: test.info().outputPath("farm.png") });
    const over = () => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(await over()).toBeLessThanOrEqual(0);
    await page.getByTestId("money-card").click();
    await expect(page.getByTestId("whole-farm")).toBeVisible();
    expect(await over()).toBeLessThanOrEqual(0);
    // The table itself needs no sideways scrolling either.
    expect(await page.getByTestId("whole-farm").evaluate((el) => el.firstElementChild!.scrollWidth - el.firstElementChild!.clientWidth)).toBeLessThanOrEqual(0);
    await page.screenshot({ path: test.info().outputPath("pay.png"), fullPage: true });
  });
}
