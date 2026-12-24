import { expect, type Page } from "@playwright/test";

export const PASSWORD = "e2e-password-123";
const WEB_PORT = Number(process.env.E2E_PORT) || 5390;
export const API_URL = `http://localhost:${WEB_PORT + 1}`;
export const MOCK_AUTH_URL = `http://localhost:${WEB_PORT + 2}`;
export const SESSION_KEY = "farm.auth.session";

/** A fresh address per test so runs never collide in the e2e database. */
export function uniqueEmail(tag = "user") {
  return `e2e-${tag}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@example.test`;
}

/** Collects uncaught page errors so each test can assert the app stayed healthy. */
export function trackPageErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(String(error)));
  return errors;
}

/** Creates an account and stops on the dashboard. */
export async function createAccount(page: Page, email = uniqueEmail()) {
  await page.goto("/signup");
  await page.getByLabel("Name").fill("E2E Grower");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
  return email;
}

/** Creates an account and opens the new, still empty farm. */
export async function signUp(page: Page, email = uniqueEmail()) {
  await createAccount(page, email);
  await page.goto("/farm");
  return email;
}

export async function logIn(page: Page, email: string, password = PASSWORD) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in" }).click();
}

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");

/**
 * Moves to an app address the way a link does, without loading the page again, so what the farmer typed and has not
 * saved (prices, loan terms, ticked rules) stays, as it does when they tap through the farm.
 */
export async function goToPath(page: Page, path: string) {
  await page.evaluate((to) => {
    window.history.pushState({}, "", to);
    window.dispatchEvent(new PopStateEvent("popstate"));
  }, path);
  await expect(page).toHaveURL(new RegExp(`${escapeRegExp(path)}$`));
}

/** Where each screen of the old step bar lives in the farm. */
export const STEP_PATHS: Record<string, string> = {
  Design: "/farm/sheds",
  "Site & rules": "/farm/sheds",
  Cost: "/farm/money/cost",
  Earnings: "/farm/money/earnings",
  Loan: "/farm/money/loan",
  Risk: "/farm/money/risk",
  "AI summary": "/farm/money/summary",
  Report: "/farm/money/report",
};

/** Opens a screen of the farm by its English name and waits until it is showing. */
export async function goToStep(page: Page, name: string) {
  const path = STEP_PATHS[name];
  if (!path) throw new Error(`No farm path for the step "${name}"`);
  await goToPath(page, path);
  if (name === "Design") await expect(page.getByTestId("part-editor")).toBeVisible();
  else if (name === "Site & rules") {
    await openDetails(page);
    await expect(page.getByTestId("siting-checklist")).toBeVisible();
  }
  else await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
}

/** Opens a part of the farm from the row under the shed; nothing happens when it is open already. */
export async function openPart(page: Page, name: string) {
  const button = page.getByRole("group", { name: "Parts of the farm" }).getByRole("button", { name, exact: true });
  if ((await button.getAttribute("aria-pressed")) !== "true") await button.click();
  await expect(page.getByTestId("part-editor").getByRole("heading", { level: 2, name, exact: true }).first()).toBeVisible();
}

/** Opens what the open part needs, costs and rests on. */
export async function openDetails(page: Page) {
  const details = page.getByTestId("part-editor").locator("details").first();
  if ((await details.getAttribute("open")) === null) await details.locator("summary").first().click();
}

/** Opens the main menu of a farm page: the other pages, language, colours, signing out. */
export async function openMenu(page: Page) {
  await page.getByRole("button", { name: "Menu", exact: true }).click();
}

/** Opens Saved setups from the farm header. */
export async function openSavedSetups(page: Page) {
  await page.getByRole("button", { name: "My farms" }).click();
}

/** Opens the Cost screen, the first page of figures. */
export async function openResults(page: Page) {
  await goToStep(page, "Cost");
}

/** Fills every setup step via the recommended preset plus a location. */
export async function configureSetup(
  page: Page,
  state = "Maharashtra",
  district = "Pune",
  { waitForResults = true }: { waitForResults?: boolean } = {}
) {
  await page.getByRole("button", { name: /Use recommended/i }).click();
  await page.getByRole("combobox", { name: "State" }).selectOption(state);
  await page.getByRole("combobox", { name: "District" }).selectOption(district);
  // Results recalculate automatically once the setup is complete; the farm header says so.
  if (waitForResults) await expect(page.getByTestId("calc-status")).toHaveText(/Up to date/);
}

/** The first setup question. */
export async function choosePlace(page: Page, state = "Maharashtra", district = "Pune") {
  await page.getByLabel("State").selectOption(state);
  await page.getByLabel("District").selectOption(district);
  await page.getByRole("button", { name: "Next" }).click();
}

/** Signed in already: the setup questions with a bird count and a district, land skipped: the real planner answers with one farm. */
export async function answerQuestions(
  page: Page,
  { goal = /Meat/, birds = "1000", state = "Maharashtra", district = "Pune" }: { goal?: RegExp; birds?: string; state?: string; district?: string } = {}
) {
  await page.goto("/start");
  await choosePlace(page, state, district);
  await page.getByRole("button", { name: goal }).click();
  await page.getByLabel("Birds").fill(birds);
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Skip, I don't know yet" }).click();
}

/** A farm planned on this device before planning needed an account, opened. */
export async function openDeviceFarm(page: Page) {
  await page.goto("/privacy");
  await page.evaluate(() => {
    const config = { length: 20, width: 7, eavesHeight: 2.4, ridgeHeight: 3.6, shedCount: 1, birdType: "broiler", housingSystem: "open-sided", farmingModel: "independent", state: "Maharashtra", district: "Pune" };
    const farm = { requestKey: "{}", config, assumptions: {}, loanTerms: null, edited: false, welcome: null, goal: null };
    window.localStorage.setItem("farm.guest.v1", JSON.stringify({ v: 1, farm }));
  });
  await page.goto("/start/farm");
}

/** Waits until the open farm is in the account. */
export async function expectSaved(page: Page) {
  await expect(page.getByTestId("save-status")).toHaveText("Saved", { timeout: 15_000 });
}

/** The questions answered and the farm they led to opened, from the farms offered. */
export async function planFarm(page: Page, answers?: Parameters<typeof answerQuestions>[1]) {
  await answerQuestions(page, answers);
  await page.getByRole("button", { name: "Open this farm: What you asked for" }).click();
}
