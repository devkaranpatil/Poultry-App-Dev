import { expect, test } from "@playwright/test";
import { createAccount, expectSaved, openDeviceFarm, openSection, planFarm, trackPageErrors } from "./helpers";

// English text of the locale key summary.signIn.
const SIGN_IN_LABEL = "Log in";

test("questions → 3D farm → change length → cost updates → Earnings → back → reload keeps it", async ({ page }) => {
  const errors = trackPageErrors(page);
  await createAccount(page);
  await planFarm(page);
  await expect(page).toHaveURL(/\/farm$/);
  const welcome = page.getByRole("region", { name: "This is your suggested farm" });
  await expect(welcome).toContainText("1,000 birds");
  const close = welcome.getByRole("button", { name: "Close" });
  // On a phone the note must not push its Close button out of view.
  await expect(close).toBeInViewport();
  await close.click();
  await expect(welcome).toHaveCount(0);

  await expect(page.getByTestId("calc-status")).toHaveText(/Up to date/, { timeout: 15000 });
  const figures = page.getByTestId("top-figures");
  const before = await figures.textContent();
  await openSection(page, "Sheds & land");
  const length = page.getByRole("spinbutton", { name: "Length" });
  await length.fill(String(Number(await length.inputValue()) + 10));
  await length.blur();
  await expect(page.getByTestId("calc-status")).toHaveText(/Up to date/, { timeout: 15000 });
  await expect(figures).not.toHaveText(before ?? "");

  const tabs = page.getByRole("navigation", { name: "Farm tabs" });
  await tabs.getByRole("link", { name: "Earnings" }).click();
  await expect(page).toHaveURL(/\/farm\/money\/earnings$/);
  await tabs.getByRole("link", { name: "Farm" }).click();
  await expect(page).toHaveURL(/\/farm$/);

  await expectSaved(page);
  const edited = await page.getByRole("spinbutton", { name: "Length" }).inputValue();
  await page.reload();
  await expect(page.getByRole("spinbutton", { name: "Length" })).toHaveValue(edited);
  await expect(page.getByRole("region", { name: "This is your suggested farm" })).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});

test("answering again adds another farm, and both save themselves", async ({ page }) => {
  await createAccount(page);
  await planFarm(page);
  await expect(page).toHaveURL(/\/farm$/);
  await expectSaved(page);
  await planFarm(page, { district: "Nashik" });
  await expect(page.getByRole("link", { name: /Nashik, Maharashtra/ })).toBeVisible();
  await expectSaved(page);

  await page.goto("/dashboard");
  await expect(page.getByTestId("setup-card")).toHaveCount(2);
  await expect(page.getByRole("heading", { name: "Broiler farm, Pune" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Broiler farm, Nashik" })).toBeVisible();
});

test("Back from the chosen farm returns to the farms offered", async ({ page }) => {
  await createAccount(page);
  await planFarm(page);
  await expect(page).toHaveURL(/\/farm$/);
  await page.goBack();
  await expect(page).toHaveURL(/\/start\/result$/);
});

test("Ask AI on a farm kept on the device asks the visitor to sign in", async ({ page }) => {
  await openDeviceFarm(page);
  await page.getByRole("navigation", { name: "Farm tabs" }).getByRole("link", { name: "Ask AI" }).click();
  await expect(page).toHaveURL(/\/start\/farm\/ask$/);
  await expect(page.getByRole("link", { name: SIGN_IN_LABEL })).toBeVisible();
});

test("the current tab is scrolled into view in the phone's tab bar (audit F12)", async ({ page }) => {
  await page.goto("/demo/ask");
  const nav = page.getByRole("navigation", { name: "Farm tabs" });
  const current = nav.locator('[aria-current="page"]');
  await expect(current).toHaveText("Ask AI");
  await expect
    .poll(async () => {
      const [bar, tab] = await Promise.all([nav.boundingBox(), current.boundingBox()]);
      return Boolean(bar && tab && tab.x >= bar.x - 1 && tab.x + tab.width <= bar.x + bar.width + 1);
    })
    .toBe(true);
});
