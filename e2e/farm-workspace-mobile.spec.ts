import { expect, test, type Page } from "@playwright/test";
import { configureSetup, goToStep, openPart, signUp, trackPageErrors } from "./helpers";

async function noSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

// A signed-in farmer's own farm on a phone: the 3D model, the sections, and a money tab. Real backend.
test("the farm screen: parts under the 3D model, and the money pages", async ({ page }) => {
  const errors = trackPageErrors(page);
  await signUp(page);
  await configureSetup(page, "Maharashtra", "Pune");
  await expect(page.getByTestId("part-editor")).toHaveAttribute("data-part", "climate");
  await expect(page.getByTestId("scene-canvas")).toBeVisible({ timeout: 30_000 });
  await noSideScroll(page);

  await openPart(page, "Feeding");
  await expect(page.getByTestId("scene-canvas")).toHaveAttribute("data-view", "focus-feeding");
  await expect(page.getByTestId("part-editor")).toHaveAttribute("data-part", "feeding");
  await noSideScroll(page);

  await openPart(page, "Size");
  const length = page.getByRole("spinbutton", { name: "Length (m)" });
  await length.fill("28");
  await length.blur();
  await expect(page.getByTestId("calc-status")).toHaveText(/Up to date/);
  await expect(page.getByTestId("money-card")).toContainText("₹");

  await goToStep(page, "Earnings");
  await expect(page).toHaveURL(/\/farm\/money\/earnings$/);
  await expect(page.getByTestId("step-earnings")).toBeVisible();
  await noSideScroll(page);
  await page.getByRole("navigation", { name: "Farm pages" }).getByRole("link", { name: "Farm" }).click();
  await expect(page.getByTestId("money-card")).toBeVisible();
  expect(errors).toEqual([]);
});
