import { expect, test } from "@playwright/test";

test.use({ viewport: { width: 360, height: 640 } });

for (const [language, talk, order] of [["en", /Talk to/, "start another farm"], ["hi", /./, "नया फार्म बनाओ"], ["mr", /./, "नवीन फार्म सुरू करा"]] as const) {
  test(`the account question fits a small phone (${language})`, async ({ page }) => {
    await page.addInitScript((locale) => window.localStorage.setItem("farm.locale", locale), language);
    await page.goto("/demo");
    await expect(page.getByTestId("money-card")).toBeVisible();
    const bar = page.getByTestId("voice-bar");
    await bar.getByRole("button", { name: talk }).first().click();
    await bar.getByRole("textbox").fill(order);
    await bar.getByRole("textbox").press("Enter");
    const choices = page.getByTestId("guide-choices").getByRole("button");
    await expect(choices).toHaveCount(2);
    for (const choice of await choices.all()) {
      await choice.scrollIntoViewIfNeeded();
      const box = (await choice.boundingBox())!;
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(360);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  });
}
