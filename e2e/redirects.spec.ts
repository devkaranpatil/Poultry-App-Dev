import { expect, test } from "@playwright/test";
import { createAccount, signUp } from "./helpers";

test.describe("old addresses", () => {
  test("the old estimate page opens the setup questions", async ({ page }) => {
    await createAccount(page);
    await page.goto("/estimate");
    await expect(page).toHaveURL(/\/start$/);
  });

  test("an old workspace link opens the same screen of the farm", async ({ page }) => {
    await signUp(page);
    await page.goto("/visualizer?step=cost");
    await expect(page).toHaveURL(/\/farm\/money\/cost$/);
  });

  test("an old demo link opens that screen of the demo farm, without an account", async ({ page }) => {
    await page.goto("/demo?step=cost");
    await expect(page).toHaveURL(/\/demo\/money\/cost$/);
    await expect(page.getByText("Demo farm near Nagpur")).toBeVisible();
  });
});
