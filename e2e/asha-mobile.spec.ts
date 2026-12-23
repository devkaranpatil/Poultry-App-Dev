import { expect, test } from "@playwright/test";

const SHOTS = process.env.SHOTS;
const TALK = { en: "make it 3 metres high", hi: "शेड बड़ा करो", mr: "शेड मोठे करा" };

for (const locale of ["en", "hi", "mr"] as const) {
  test(`a question and its answers fit a small phone (${locale})`, async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.addInitScript((value) => window.localStorage.setItem("farm.locale", value), locale);
    await page.goto("/demo");
    await expect(page.getByTestId("money-card")).toBeVisible();
    const bar = page.getByTestId("voice-bar");
    await bar.locator("button[aria-expanded]").click();
    await bar.getByRole("textbox").fill(TALK[locale]);
    await bar.getByRole("textbox").press("Enter");
    const buttons = page.getByTestId("guide-choices").getByRole("button");
    await expect(buttons.first()).toBeVisible();
    const box = (await page.getByTestId("guide-window").boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(360);
    for (const button of await buttons.all()) {
      await expect(button).toBeInViewport({ ratio: 1 });
      expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
    }
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/phone-${locale}.png` });
    await buttons.first().click();
    await expect(page.getByTestId("guide-choices")).toBeHidden();
    await expect(bar.getByTestId("guide-line")).not.toHaveText("");
    if (SHOTS) await page.screenshot({ path: `${SHOTS}/phone-${locale}-done.png` });
  });
}
