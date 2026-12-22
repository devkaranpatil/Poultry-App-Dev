import { expect, test } from "@playwright/test";
import { createAccount, trackPageErrors } from "./helpers";

// The real planner answers these: no mocks, phone size (Pixel 7 project).
test.describe("setup questions to suggested farm", () => {
  test("100 floor layers in Pune give a guest farm", async ({ page }) => {
    const errors = trackPageErrors(page);
    await createAccount(page);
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

    await page.getByRole("button", { name: "Open this farm: What you asked for" }).click();
    await expect(page).toHaveURL(/\/farm$/);
    await expect(page.getByRole("region", { name: "This is your suggested farm" })).toContainText("100 birds");
    // Nothing scrolls sideways on a phone.
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test("money only with loan 'Not sure' shows the farm with and without a loan", async ({ page }) => {
    const errors = trackPageErrors(page);
    await createAccount(page);
    await page.goto("/start");
    await page.getByRole("radio", { name: /Eggs/ }).check({ force: true });
    await page.getByRole("radio", { name: "In cages" }).check({ force: true });
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("Money to invest (₹)").fill("2500000");
    await page.getByRole("button", { name: "Next" }).click();
    // Each question starts at the top, with the guide asking it.
    await expect(page.getByTestId("guide-line")).toBeInViewport();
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
    await createAccount(page);
    await page.goto("/start");
    await page.getByRole("radio", { name: /Meat/ }).check({ force: true });
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByLabel("Birds").fill("750");
    await page.reload();
    await page.getByRole("button", { name: "Next" }).click();
    await expect(page.getByLabel("Birds")).toHaveValue("750");
  });
});
