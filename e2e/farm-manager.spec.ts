import { expect, test, type Page } from "@playwright/test";
import { configureSetup, expectSaved, goToPath, openPart, signUp, trackPageErrors } from "./helpers";

test.describe.configure({ timeout: 120_000 });

const over = (page: Page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
const type = async (page: Page, label: string | RegExp, value: string) => {
  // The − and + beside a number have its name too.
  const box = page.getByRole("spinbutton", { name: label }).or(page.getByRole("textbox", { name: label }));
  await box.fill(value);
  await box.blur();
};
/** A day in India, some days ago, as the date box takes it. */
const daysAgo = (days: number) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date(Date.now() - days * 86_400_000));
const shot = (page: Page, name: string, fullPage = true) => page.screenshot({ path: test.info().outputPath(`${name}.png`), fullPage });

test("a farmer runs the farm and a worker helps from a phone, without ever seeing money", async ({ page, browser, baseURL }) => {
  const errors = trackPageErrors(page);
  await signUp(page);
  await configureSetup(page, "Maharashtra", "Nagpur");
  await expectSaved(page);

  await goToPath(page, "/farm/today");
  await page.getByRole("link", { name: "New chicks came" }).click();
  await type(page, "How many chicks", "1000");
  await page.getByLabel("The day they came").fill(daysAgo(6));
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByTestId("flock-card")).toContainText("1,000 birds, day 6");
  await expect(page.locator('[data-alert="vaccine-due"]')).toBeVisible();

  await page.getByRole("link", { name: /^Stock/ }).click();
  await type(page, /How much is there now/, "500");
  await page.getByRole("button", { name: "Add", exact: true }).click();
  await expect(page.getByTestId("stock-item")).toContainText("500 kg");

  await page.goBack();
  await page.getByRole("link", { name: /^Workers/ }).click();
  await type(page, "The worker's name", "Ramu");
  await page.getByRole("button", { name: "Make a link" }).click();
  const link = await page.getByLabel("Send this link to Ramu").inputValue();
  await shot(page, "workers");

  // The worker's phone: another browser, no account.
  const phone = await browser.newContext({ baseURL, viewport: { width: 360, height: 640 } });
  const work = await phone.newPage();
  const sent: string[] = [];
  work.on("response", async (response) => {
    if (response.url().includes("/api/worker")) sent.push(await response.text().catch(() => ""));
  });
  await work.goto(link);
  await work.getByRole("button", { name: "Join the farm" }).click();
  await expect(work.getByRole("heading", { name: "Hello, Ramu" })).toBeVisible();
  await work.getByRole("link", { name: "Write today" }).click();
  await type(work, "Birds that died", "40");
  await type(work, "Feed given (kg)", "60.5");
  await shot(work, "worker-day");
  await work.getByRole("button", { name: "Save" }).click();
  await expect(work.getByTestId("flock-card")).toContainText("960 birds");
  await expect(work.getByRole("link", { name: /^Stock/ })).toContainText("439.5 kg");
  expect(await over(work)).toBeLessThanOrEqual(0);
  await shot(work, "worker");
  expect(sent.length).toBeGreaterThan(0);
  expect(sent.join("")).not.toMatch(/inr|price|loan|₹/i);

  // The farmer sees it: in the list, on the tab and over the shed.
  await goToPath(page, "/farm/today");
  await page.reload();
  await expect(page.locator('[data-alert="deaths-sudden"]')).toContainText("Call a veterinarian today.");
  await shot(page, "today");
  await page.getByRole("link", { name: "Vaccines and days" }).click();
  await expect(page.getByText("Ramu")).toBeVisible();
  await page.getByRole("button", { name: /^Done: RD F1/ }).click();
  await expect(page.getByRole("button", { name: /^Not done: RD F1/ })).toBeVisible();
  await shot(page, "flock");
  await page.getByRole("link", { name: "Farm", exact: true }).click();
  const mark = page.getByTestId("shed-alert-broiler");
  await expect(mark).toHaveAttribute("data-level", "now");
  await shot(page, "farm", false);
  await mark.click();
  await expect(page).toHaveURL(/\/farm\/today$/);

  // Used once; and taken off, the phone stops at once.
  const other = await phone.newPage();
  await other.goto(link);
  await other.getByRole("button", { name: "Join the farm" }).click();
  await expect(other.getByText(/Ask the farmer for a new one/)).toBeVisible();
  await page.getByRole("link", { name: /^Workers/ }).click();
  await page.getByRole("button", { name: "Take Ramu off the farm" }).click();
  await page.getByRole("button", { name: "Yes, take off" }).click();
  await expect(page.getByTestId("worker")).toHaveCount(0);
  await work.reload();
  await expect(work.getByText(/not on this farm any more/)).toBeVisible();
  await phone.close();
  expect(errors).toEqual([]);
});

test("a running flock stays with its house when the other houses change", async ({ page }) => {
  page.setDefaultTimeout(15_000);
  const errors = trackPageErrors(page);
  // "Saved" is still on the screen for a moment after a change, so the save itself is waited for.
  const andSaved = async (change: () => Promise<void>) => {
    const sent = page.waitForResponse((response) => response.request().method() === "PUT" && response.url().includes("/api/configurations/") && response.ok());
    await change();
    await sent;
    await expectSaved(page);
  };
  await signUp(page);
  await configureSetup(page, "Maharashtra", "Nagpur");
  const houses = page.getByTestId("shed-switch").getByRole("button");
  await openPart(page, "Birds");
  const add = page.getByRole("group", { name: "Add a house" }).getByRole("button", { name: "+ Broiler" });
  await add.click();
  await expect(houses).toHaveCount(3);
  await expectSaved(page);

  // Birds come into house 2.
  await goToPath(page, "/farm/today?do=new");
  await page.getByRole("radio", { name: /House 2: Broiler/ }).check({ force: true });
  await type(page, "How many chicks", "700");
  await shot(page, "which-shed");
  await page.getByRole("button", { name: "Save" }).click();
  const card = page.getByTestId("flock-card");
  await expect(card).toContainText("House 2: Broiler");

  // House 1 gets three more sheds: the birds are still in house 2, on Today and in 3D.
  await goToPath(page, "/farm");
  await houses.filter({ hasText: "House 1" }).click();
  await openPart(page, "Size");
  await andSaved(() => type(page, "Number of sheds", "4"));
  await goToPath(page, "/farm/today");
  await page.reload();
  await expect(card.getByRole("heading")).toHaveText("House 2: Broiler");
  await expect(card).toContainText("700 birds");

  // House 2 is taken away and another added: the birds do not move into the new one.
  await goToPath(page, "/farm");
  await openPart(page, "Birds");
  await andSaved(() => page.getByRole("button", { name: /^Remove House 2/ }).click());
  await expect(page.getByTestId("shed-switch")).toHaveCount(0);
  await andSaved(() => add.click());
  await expect(houses).toHaveCount(3);
  await goToPath(page, "/farm/today");
  await page.reload();
  await expect(card.getByRole("heading")).toHaveText("Broiler (its house is no longer on the farm)");
  await card.getByRole("link", { name: "Write today" }).click();
  await type(page, "Birds that died", "2");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(card).toContainText("698 birds");

  // The long name fits a small phone in every language.
  await page.setViewportSize({ width: 360, height: 640 });
  for (const language of ["en", "hi", "mr"]) {
    await page.evaluate((locale) => window.localStorage.setItem("farm.locale", locale), language);
    for (const path of ["/farm/today", "/farm/today?do=new"]) {
      await page.goto(path);
      await expect(page.locator("main h1, main h2").first()).toBeVisible();
      expect(await over(page), `${language} ${path}`).toBeLessThanOrEqual(0);
      await shot(page, `phone-${language}${path.includes("new") ? "-new" : ""}`);
    }
  }
  expect(errors).toEqual([]);
});
