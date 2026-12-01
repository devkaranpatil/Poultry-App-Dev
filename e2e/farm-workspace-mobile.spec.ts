import { expect, test, type Page } from "@playwright/test";
import { configureSetup, openSection, signUp, trackPageErrors } from "./helpers";

async function noSideScroll(page: Page) {
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
}

// A signed-in farmer's own farm on a phone: the 3D model, the sections, a money tab and Ask AI. Real backend.
test("the farm screen: sections beside the 3D model, money tabs and Ask AI", async ({ page }) => {
  const errors = trackPageErrors(page);
  await signUp(page);
  await configureSetup(page, "Maharashtra", "Pune");
  await expect(page.getByRole("heading", { level: 1, name: "Climate" })).toBeVisible();
  await expect(page.getByTestId("scene-canvas")).toBeVisible({ timeout: 30_000 });
  await noSideScroll(page);

  await openSection(page, "Feed & calcium");
  await expect(page.getByTestId("scene-canvas")).toHaveAttribute("data-view", "focus-feeding");
  // The section's own controls, below the model (the model has its own part sheet on a phone).
  const panel = page.getByTestId("section-panel");
  await expect(panel.getByTestId("part-editor")).toHaveAttribute("data-part", "feeding");
  await noSideScroll(page);

  await openSection(page, "Sheds & land");
  await panel.getByTestId("properties-panel").getByRole("button", { name: "Size", exact: true }).click();
  const length = page.getByRole("spinbutton", { name: "Length (m)" });
  await length.fill("28");
  await length.blur();
  await expect(page.getByTestId("calc-status")).toHaveText(/Up to date/);
  await expect(page.getByTestId("top-figures")).toContainText("₹");

  const tabs = page.getByRole("navigation", { name: "Farm tabs" });
  await tabs.getByRole("link", { name: "Earnings" }).click();
  await expect(page).toHaveURL(/\/farm\/money\/earnings$/);
  await expect(page.getByTestId("step-earnings")).toBeVisible();
  await noSideScroll(page);
  await tabs.getByRole("link", { name: "Ask AI" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Ask AI" })).toBeVisible();
  await tabs.getByRole("link", { name: "Farm" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Sheds & land" })).toBeVisible();
  expect(errors).toEqual([]);
});
