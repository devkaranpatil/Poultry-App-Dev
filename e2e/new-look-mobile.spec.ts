import { expect, test } from "@playwright/test";
import { trackPageErrors } from "./helpers";

// The trial of the new look (part 1 of the frontend rebuild), on a phone.
test("home, first question, farm and answer work on a phone without sideways scrolling", async ({ page }) => {
  const errors = trackPageErrors(page);
  const fits = async () => expect(await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)).toBeLessThanOrEqual(0);

  await page.goto("/new");
  await fits();
  await page.getByRole("link", { name: "Plan my farm" }).first().click();
  await page.getByRole("radio", { name: /Meat/ }).click();
  await fits();
  await page.getByRole("button", { name: "Next" }).click();

  await page.getByRole("button", { name: "Roof", exact: true }).click();
  await page.getByTestId("part-panel").getByRole("radio", { name: "Monitor" }).click();
  await expect(page.getByRole("radio", { name: "Monitor" })).toBeChecked();
  await fits();

  await page.getByRole("link", { name: "Will it pay?" }).click();
  await expect(page.getByRole("heading", { level: 1, name: /a year at these prices/ })).toBeVisible();
  await fits();
  expect(errors).toEqual([]);
});
