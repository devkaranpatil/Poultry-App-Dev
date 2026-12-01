import { expect, test, type Page } from "@playwright/test";
import { configureSetup, goToStep, signUp, trackPageErrors } from "./helpers";

async function noSideScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test("on a phone the designer switches between setup and 3D, and the money screens have their figures", async ({ page }) => {
  const errors = trackPageErrors(page);
  await signUp(page);
  await configureSetup(page, "Maharashtra", "Pune", { waitForResults: false });

  // The designer holds both the form and the model; a toggle switches between them.
  await page.getByRole("radio", { name: "3D view" }).click();
  await expect(page.locator("canvas").first()).toBeVisible();

  await goToStep(page, "Cost");
  await expect(page.getByText("Build cost")).toBeVisible({ timeout: 30_000 });
  await noSideScroll(page);

  await goToStep(page, "Design");
  await page.getByRole("radio", { name: "Setup" }).click();
  await expect(page.getByText("Project setup")).toBeVisible();
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test("a newcomer on a phone taps from the farm to the site rules and on through the money screens", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackPageErrors(page);
  await signUp(page);
  await page.getByRole("button", { name: /Use recommended/i }).click();
  await page.getByRole("combobox", { name: "State" }).click();
  await page.getByRole("option", { name: "Maharashtra", exact: true }).click();
  await page.getByRole("combobox", { name: "District" }).click();
  await page.getByRole("option", { name: "Pune", exact: true }).click();

  await page.getByRole("link", { name: "Done, back to my farm" }).click();
  await expect(page.getByRole("heading", { name: "Your farm" })).toBeVisible();
  await page.getByRole("link", { name: /Sheds & land/ }).click();
  await page.getByRole("region", { name: "More for this section" }).getByRole("link", { name: "Site & rules" }).click();
  await expect(page).toHaveURL(/\/farm\/sheds\/site$/);

  for (const [next, path] of [
    ["Cost", /\/farm\/money\/cost$/],
    ["Earnings", /\/farm\/money\/earnings$/],
    ["Loan", /\/farm\/money\/loan$/],
  ] as const) {
    await expect(page.getByTestId("in-short")).toBeVisible({ timeout: 30_000 });
    // click() scrolls the button into view itself, and retries if a results refresh re-renders it.
    await page.getByRole("button", { name: `Next: ${next}` }).click();
    await expect(page).toHaveURL(path);
    await expect(page.getByRole("heading", { level: 1, name: next })).toBeVisible();
  }
  // The phone's back button goes to the screen before.
  await page.goBack();
  await expect(page.getByRole("heading", { level: 1, name: "Earnings" })).toBeVisible();

  await noSideScroll(page);
  expect(errors).toEqual([]);
});
