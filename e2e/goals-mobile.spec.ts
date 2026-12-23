import { expect, test } from "@playwright/test";

const SHOTS = process.env.SHOTS;
const DISLIKE = { en: "I don't like this farm", hi: "यह फार्म पसंद नहीं है", mr: "हा फार्म आवडला नाही" };

for (const [locale, words] of Object.entries(DISLIKE)) {
  test(`what is wrong, and the farm on offer, fit a small phone (${locale})`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.addInitScript((lang) => window.localStorage.setItem("farm.locale", lang), locale);
    await page.goto("/demo");
    const bar = page.getByTestId("voice-bar");
    await expect(page.getByTestId("money-card")).toBeVisible();
    if (!(await bar.getByRole("textbox").isVisible())) await bar.getByRole("button", { name: /Asha|आशा/ }).first().click();
    await bar.getByRole("textbox").fill(words);
    await bar.getByRole("textbox").press("Enter");
    const buttons = page.getByTestId("guide-choices").getByRole("button");
    await expect(buttons).toHaveCount(4);
    for (const button of await buttons.all()) {
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport({ ratio: 0.99 });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/phone-wrong-${locale}.png` });
    await buttons.first().click();
    const card = page.getByTestId("proposal");
    await expect(card).toBeVisible();
    const box = (await card.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/phone-offer-${locale}.png` });
  });
}
