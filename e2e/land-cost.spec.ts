import { expect, test, type Page } from "@playwright/test";
import { trackPageErrors } from "./helpers";

/** Set SHOTS to a folder to keep a picture of each screen. */
const shot = async (page: Page, name: string) => {
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: false });
};
const noSideways = async (page: Page) => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);
/** Scrolls the money page so that the element is at the top, then takes the picture. */
const at = async (page: Page, testId: string, name: string) => {
  await page.getByTestId(testId).first().evaluate((el) => el.scrollIntoView({ block: "start" }));
  await shot(page, name);
};
/** Moves as a link would: the sample farm is not kept over a reload. */
const go = (page: Page, path: string) =>
  page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
const enter = async (page: Page, id: string, value: string) => {
  const field = page.locator(`#${id}`);
  await field.fill(value);
  await field.press("Enter");
};

for (const [name, width, height, language, scheme] of [
  ["phone", 360, 740, "en", "light"],
  ["laptop", 1280, 800, "en", "dark"],
  ["phone-mr", 360, 740, "mr", "dark"],
  ["laptop-light", 1280, 800, "en", "light"],
  ["phone-hi", 360, 740, "hi", "dark"],
  // A laptop at 200% zoom lays the page out in half the pixels.
  ["zoom200", 640, 400, "en", "light"],
] as const) {
  test(`leased and bought land from Cost to Pay and Loan (${name})`, async ({ page }) => {
    const errors = trackPageErrors(page);
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: scheme, reducedMotion: "reduce" });
    await page.addInitScript((locale) => window.localStorage.setItem("farm.locale", locale), language);
    // This browser has no share sheet of its own: one that only notes that it was asked.
    await page.addInitScript(() => {
      navigator.share = async (data) => void Object.assign(window, { shared: data });
    });
    await page.goto("/demo/money/cost");
    const land = page.getByTestId("land-money");
    await expect(land).toBeVisible();

    // Too little land first: the ways out.
    await enter(page, "cost-land-area", "0.04");
    const ways = page.getByTestId("land-ways");
    await expect(ways).toBeVisible();
    await enter(page, "way-lease-rent", "40,000");
    await at(page, "land-ways", `${name}-ways`);
    await noSideways(page);

    // Then room enough, with a leased and a bought piece.
    await enter(page, "cost-land-area", "3");
    await expect(ways).toBeHidden();
    await land.getByRole("button").filter({ hasText: /leased|भाड्याची|पट्टे की/ }).click();
    await enter(page, "land-new-area", "1");
    const adding = page.getByTestId("land-adding");
    await adding.getByRole("radio").first().click();
    await adding.getByRole("button").first().focus();
    await adding.locator("button:not([role=radio])").first().click();
    await enter(page, "land-piece-1-rent", "40000");
    await enter(page, "land-piece-1-years", "4");
    await land.getByRole("button").filter({ hasText: /bought land|विकत घेतलेली जमीन जोडा|खरीदी ज़मीन जोड़ें/ }).click();
    await enter(page, "land-new-area", "1");
    await adding.getByRole("radio").first().click();
    await adding.locator("button:not([role=radio])").first().click();
    await enter(page, "land-piece-2-price", "15,00,000");
    await page.getByTestId("land-piece-2").getByRole("radio").nth(1).click();
    await enter(page, "land-piece-2-loanSharePct", "80");
    await enter(page, "land-piece-2-interestPct", "10");
    await enter(page, "land-piece-2-tenureYears", "8");
    // The recalculation ends; it does not go round for ever.
    await expect(page.getByTestId("calc-status")).not.toHaveText(/…$/, { timeout: 15_000 });
    await at(page, "land-money", `${name}-land`);
    await at(page, "land-piece-2", `${name}-piece`);
    await at(page, "highest-rent", `${name}-highest`);
    await at(page, "land-warnings", `${name}-warnings`);
    await page.getByTestId("land-compare").locator("summary").click();
    await enter(page, "compare-years", "10");
    await enter(page, "compare-price", "800000");
    await at(page, "land-compare", `${name}-compare`);
    await noSideways(page);

    // A phone tells what the link holds before its share sheet, which the button then opens.
    if (width < 768) {
      await page.locator("header button").filter({ has: page.locator("svg[class*=lucide-share]") }).click();
      const told = page.locator("[data-sonner-toast]").filter({ has: page.locator("button[data-button]") });
      await expect(told).toBeVisible();
      await shot(page, `${name}-share`);
      const open = told.locator("button[data-button]");
      expect((await open.boundingBox())!.height).toBeGreaterThanOrEqual(44);
      await open.click();
      await expect.poll(() => page.evaluate(() => "shared" in window)).toBe(true);
    }

    await go(page, "/demo/pay");
    await expect(page.getByTestId("land-payback")).toBeVisible();
    await shot(page, `${name}-pay`);
    await at(page, "land-payback", `${name}-pay-lines`);
    await noSideways(page);
    await go(page, "/demo/money/earnings");
    await at(page, "land-year", `${name}-earnings`);
    await noSideways(page);
    await go(page, "/demo/money/loan");
    await at(page, "land-loan", `${name}-loan`);
    await at(page, "both-loans", `${name}-both`);
    await at(page, "land-banks", `${name}-banks`);
    await noSideways(page);
    await go(page, "/demo/money/risk");
    await at(page, "risk-land", `${name}-risk`);
    await noSideways(page);
    expect(errors).toEqual([]);
  });
}
