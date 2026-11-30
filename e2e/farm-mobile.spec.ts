import { expect, test } from "@playwright/test";
import { trackPageErrors } from "./helpers";

// Spec section 12: 100 layers → suggested farm → Water section → Ask AI button visible. Real planner, phone size.
test("100 floor layers: from the landing page to the Water section with Ask AI", async ({ page }) => {
  const errors = trackPageErrors(page);
  await page.goto("/");
  await page.getByRole("link", { name: "Try a free estimate" }).first().click();
  await expect(page).toHaveURL(/\/start$/);

  await page.getByRole("radio", { name: /Eggs/ }).check({ force: true });
  await page.getByRole("radio", { name: "On the floor" }).check({ force: true });
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Birds").fill("100");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("State").selectOption("Maharashtra");
  await page.getByLabel("District").selectOption("Pune");
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Skip, I don't know yet" }).click();

  await expect(page.getByRole("heading", { name: "Your suggested farm" })).toBeVisible();
  await page.getByRole("link", { name: "Open my farm" }).click();
  await expect(page.getByRole("heading", { name: "Your farm" })).toBeVisible();
  await page.getByRole("link", { name: /Water/ }).click();

  await expect(page).toHaveURL(/\/start\/farm\/water$/);
  await expect(page.getByRole("heading", { level: 1, name: "Water" })).toBeVisible();
  await expect(page.getByRole("region", { name: "What you need" })).toContainText("Water a day");
  await expect(page.getByRole("button", { name: "Ask AI about this" })).toBeVisible();
  await expect(page.getByText("Answers take about a minute.")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await page.getByRole("link", { name: "All sections" }).click();
  await expect(page.getByRole("heading", { name: "Your farm" })).toBeVisible();
  expect(errors).toEqual([]);
});
