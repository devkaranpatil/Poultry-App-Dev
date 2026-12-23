import { expect, test, type Page } from "@playwright/test";
import { configureSetup, goToStep, signUp, trackPageErrors } from "./helpers";

async function noSideScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test("on a phone the designer shows the setup and 3D together, and the money screens have their figures", async ({ page }) => {
  const errors = trackPageErrors(page);
  await signUp(page);
  await configureSetup(page, "Maharashtra", "Pune", { waitForResults: false });

  // The farm screen stacks the 3D model above the open part.
  await expect(page.locator("canvas").first()).toBeVisible();

  await goToStep(page, "Cost");
  await expect(page.getByText("Build cost")).toBeVisible({ timeout: 30_000 });
  await noSideScroll(page);

  await goToStep(page, "Design");
  await expect(page.getByTestId("part-editor")).toBeVisible();
  await noSideScroll(page);
  expect(errors).toEqual([]);
});

test("a newcomer on a phone taps from the farm to the site rules and on through the money screens", async ({ page }) => {
  test.setTimeout(150_000);
  const errors = trackPageErrors(page);
  await signUp(page);
  await configureSetup(page);

  // The siting rules are in the details of the shed's size.
  await goToStep(page, "Site & rules");
  await page.getByRole("navigation", { name: "Farm pages" }).getByRole("link", { name: "Will it pay?" }).click();
  await page.getByRole("link", { name: /How much money do I need/ }).click();
  await expect(page).toHaveURL(/\/farm\/money\/cost$/);

  for (const [next, path] of [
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
