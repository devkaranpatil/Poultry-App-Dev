import { expect, test, type Locator, type Page } from "@playwright/test";
import { trackPageErrors } from "./helpers";

test.use({ viewport: { width: 360, height: 640 } });

const box = async (locator: Locator) => (await locator.boundingBox())!;
const overlap = (a: { x: number; y: number; width: number; height: number }, b: typeof a) =>
  a.x < b.x + b.width - 1 && b.x < a.x + a.width - 1 && a.y < b.y + b.height - 1 && b.y < a.y + a.height - 1;

/** Nothing scrolls sideways, and the guide, the money and the tools never lie on each other or on the controls. */
async function fits(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
  const guide = page.getByTestId("voice-bar");
  const things = [page.getByTestId("money-card"), page.getByTestId("viewport-undo"), page.getByTestId("view-menu"), page.locator("#part-size")];
  await expect(async () => {
    const guideBox = await box(guide);
    for (const thing of things) expect(overlap(guideBox, await box(thing))).toBe(false);
    expect(overlap(await box(things[0]), await box(things[1]))).toBe(false);
    // It stands on the picture of the shed, never on the buttons under it.
    const picture = await box(page.getByTestId("farm-picture"));
    expect(guideBox.y).toBeGreaterThanOrEqual(picture.y);
    expect(guideBox.y + guideBox.height).toBeLessThanOrEqual(picture.y + picture.height);
  }).toPass({ timeout: 10_000 });
}

for (const language of ["en", "hi", "mr"]) {
  test(`the farm fits a small phone, closed and with a part open (${language})`, async ({ page }) => {
    const errors = trackPageErrors(page);
    await page.addInitScript((locale) => window.localStorage.setItem("farm.locale", locale), language);
    await page.goto("/demo");
    await expect(page.getByTestId("money-card")).toBeVisible();
    await fits(page);
    await page.locator("#part-roof").click();
    const editor = page.getByTestId("part-editor");
    await expect(editor).toHaveAttribute("data-part", "roof");
    await fits(page);
    expect((await box(editor)).height).toBeLessThanOrEqual(640 * 0.42 + 1);
    expect((await box(page.getByTestId("farm-picture"))).height).toBeGreaterThan(150);
    // Every button a thumb needs is big enough.
    for (const button of await page.locator("#part-roof, [data-testid=viewport-undo], [data-testid=view-menu]").all()) expect((await box(button)).height).toBeGreaterThanOrEqual(48);
    expect(errors).toEqual([]);
  });
}

test("the phone's Back button closes the part, however many were opened", async ({ page }) => {
  await page.goto("/demo");
  for (const part of ["roof", "feeding", "water"]) await page.locator(`#part-${part}`).click();
  await expect(page).toHaveURL(/\/demo\/water$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/demo$/);
  await expect(page.getByTestId("part-editor")).toHaveCount(0);
});

test("the guide leaves Next free on a money page", async ({ page }) => {
  await page.goto("/demo/money/loan");
  const next = page.getByRole("button", { name: /^Next:/ });
  await expect(page.getByTestId("calc-status")).toHaveText(/Up to date/);
  // As the page opens, and scrolled to its end.
  expect(overlap(await box(next), await box(page.getByTestId("voice-bar")))).toBe(false);
  await expect(async () => {
    await next.evaluate((button) => button.closest("nav")!.scrollIntoView({ block: "end", behavior: "instant" }));
    const [nextBox, guideBox] = [await box(next), await box(page.getByTestId("voice-bar"))];
    expect(overlap(nextBox, guideBox), JSON.stringify([nextBox, guideBox])).toBe(false);
  }).toPass({ timeout: 10_000 });
});
