import { expect, test } from "@playwright/test";
import { trackPageErrors } from "./helpers";

// The real planner answers these: no mocks, no account, phone size (Pixel 7 project).
test.describe("setup questions to suggested farm", () => {
  test("100 floor layers in Pune give a suggested farm with sheds, birds and money", async ({ page }) => {
    const errors = trackPageErrors(page);
    await page.goto("/start");
    await page.getByRole("radio", { name: /Eggs/ }).check({ force: true });
    await page.getByRole("radio", { name: "On the floor" }).check({ force: true });
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("Birds").fill("100");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("State").selectOption("Maharashtra");
    await page.getByLabel("District").selectOption("Pune");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Skip, I don't know yet" }).click();

    await expect(page).toHaveURL(/\/start\/result$/);
    await expect(page.getByRole("heading", { name: "Your suggested farm" })).toBeVisible();
    await expect(page.getByTestId("result-sheds")).toContainText("Number of sheds");
    await expect(page.getByTestId("result-birds")).toContainText("100");
    await expect(page.getByTestId("result-money")).toContainText("Profit after all running costs, not sales.");
    await expect(page.getByTestId("result-climate")).toBeVisible();
    // Nothing scrolls sideways on a phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test("money only with loan 'Not sure' shows the farm with and without a loan", async ({ page }) => {
    const errors = trackPageErrors(page);
    await page.goto("/start");
    await page.getByRole("radio", { name: /Eggs/ }).check({ force: true });
    await page.getByRole("radio", { name: "In cages" }).check({ force: true });
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("Money to invest (₹)").fill("2500000");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("radio", { name: /Not sure/ }).check({ force: true });
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("State").selectOption("Maharashtra");
    await page.getByLabel("District").selectOption("Pune");
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Skip, I don't know yet" }).click();

    await expect(page.getByRole("heading", { name: "With a loan or without" })).toBeVisible();
    await expect(page.getByRole("region", { name: "With a bank loan" })).toBeVisible();
    await expect(page.getByRole("region", { name: "Without a loan" })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test("a reload keeps the answers", async ({ page }) => {
    await page.goto("/start");
    await page.getByRole("radio", { name: /Meat/ }).check({ force: true });
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("Birds").fill("750");
    await page.reload();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByLabel("Birds")).toHaveValue("750");
  });
});
