import { expect, test } from "@playwright/test";
import { configureSetup, expectSaved, goToPath, signUp } from "./helpers";

test.use({ viewport: { width: 360, height: 640 } });
test.describe.configure({ timeout: 120_000 });

test("the farm manager fits a small phone in three languages", async ({ page }) => {
  await signUp(page);
  await configureSetup(page, "Maharashtra", "Nagpur");
  await expectSaved(page);
  await goToPath(page, "/farm/today?do=new");
  await page.locator("form button[type=submit]").click();
  await expect(page.getByTestId("flock-card")).toBeVisible();
  // By keyboard: a test's mouse would rest on the guide, who then opens over the page. A finger does not.
  for (const language of ["en", "hi", "mr"]) {
    await page.evaluate((locale) => window.localStorage.setItem("farm.locale", locale), language);
    for (const screen of ["", "?do=stock", "?do=workers", "?do=day", "?do=flock"]) {
      await page.goto("/farm/today");
      await expect(page.getByTestId("flock-card")).toBeVisible();
      if (screen === "?do=day" || screen === "?do=flock") await page.locator(`[data-testid=flock-card] a[href*="${screen.slice(1)}"]`).press("Enter");
      else if (screen) await page.locator(`main a[href$="${screen}"]`).press("Enter");
      const wide = await page.evaluate(() => {
        const main = document.querySelector("main")!;
        return Math.max(document.documentElement.scrollWidth - window.innerWidth, main.scrollWidth - main.clientWidth);
      });
      expect(wide, `${language} ${screen}`).toBeLessThanOrEqual(0);
      // Nothing on a phone is too small to tap.
      for (const button of await page.locator("main button:visible").all()) expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await page.screenshot({ path: test.info().outputPath(`${language}${screen.replace(/\W+/g, "-")}.png`) });
    }
  }
});
