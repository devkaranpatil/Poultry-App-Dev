import { expect, test } from "@playwright/test";
import { configureSetup, signUp, trackPageErrors } from "./helpers";

// A signed-in farmer's own farm: sections, a money screen inside Money, and the designer. Real backend, phone size.
test("the farm: sections, money screens and the designer", async ({ page }) => {
  const errors = trackPageErrors(page);
  await signUp(page);
  await configureSetup(page, "Maharashtra", "Pune", { waitForResults: false });

  // The workspace saves its draft 300 ms after the last change; wait for it before a full page load reads it.
  await expect
    .poll(() => page.evaluate(() => window.localStorage.getItem("farm.draft.v2") ?? ""))
    .toContain("Pune");

  await page.goto("/farm");
  await expect(page.getByRole("heading", { name: "Your farm" })).toBeVisible();
  await page.getByRole("link", { name: /Money/ }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Money" })).toBeVisible();
  await page.getByRole("region", { name: "More for this section" }).getByRole("link", { name: /Earnings/ }).click();
  await expect(page).toHaveURL(/\/farm\/money\/earnings$/);
  await expect(page.getByTestId("step-earnings")).toBeVisible();

  await page.goto("/farm/sheds");
  await page.getByRole("button", { name: "Customise shed in 3D" }).click();
  await expect(page).toHaveURL(/\/farm\/design$/);
  await expect(page.getByRole("spinbutton", { name: "Number of sheds" })).toBeVisible();
  await page.getByRole("link", { name: "Done, back to my farm" }).click();
  await expect(page.getByRole("heading", { name: "Your farm" })).toBeVisible();

  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  expect(errors).toEqual([]);
});
