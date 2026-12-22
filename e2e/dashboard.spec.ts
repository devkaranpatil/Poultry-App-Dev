import { expect, test } from "@playwright/test";
import { configureSetup, expectSaved, openSection, SESSION_KEY, signUp, trackPageErrors } from "./helpers";

test.describe("dashboard", () => {
  test("a new account sees an empty dashboard and can start a design", async ({ page }) => {
    const errors = trackPageErrors(page);
    await signUp(page);
    await page.goto("/dashboard");

    await expect(page.getByRole("heading", { level: 1 })).toContainText("Welcome back");
    await expect(page.getByTestId("dashboard-empty")).toBeVisible();
    await page.getByRole("button", { name: "Build it myself" }).first().click();
    await expect(page).toHaveURL(/\/farm\/sheds/);
    await expect(page.getByRole("spinbutton", { name: "Number of sheds" })).toBeVisible();
    await expect(page.getByTestId("scene-canvas")).toHaveCount(0); // an empty setup has nothing to render yet
    expect(errors).toEqual([]);
  });

  test("when saved setups cannot load, the stats say unknown instead of zero (audit F09)", async ({ page }) => {
    await signUp(page);
    await page.route("**/api/configurations**", (route) => route.abort("connectionrefused"));
    await page.goto("/dashboard");

    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible({ timeout: 30_000 });
    const stats = page.getByRole("region", { name: "Dashboard" });
    await expect(stats).toContainText("Farms—");
    await expect(stats).not.toContainText("Farms0");
  });

  test("saved setups show their cost and can be opened, duplicated and deleted", async ({ page }) => {
    await signUp(page);
    await configureSetup(page);

    await page.getByRole("button", { name: "My farms" }).click();
    await page.getByRole("textbox", { name: "Farm name" }).fill("Dash 30x10");
    await page.getByRole("button", { name: "Save a copy" }).click();
    await expect(page.getByText("Dash 30x10").first()).toBeVisible();
    await page.keyboard.press("Escape");

    // The farm saved itself beside the copy, so there is no draft left; each is a card with its estimated cost.
    await expectSaved(page);
    await page.goto("/dashboard");
    await expect(page.getByTestId("draft-card")).toHaveCount(0);
    await expect(page.getByTestId("setup-card")).toHaveCount(2);
    const card = page.getByTestId("setup-card").filter({ hasText: "Dash 30x10" });
    await expect(card).toBeVisible();
    await expect(card.getByTestId("setup-cost")).toContainText("₹");
    await expect(card).toContainText("14 × 7 m");
    await expect(card).toContainText("Broiler · 1,054");

    // The farmer can say what the farm is for, and the words stay with it.
    await card.getByRole("button", { name: "Edit details Dash 30x10" }).click();
    await page.getByRole("textbox", { name: "Description" }).fill("The plot near the canal");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(card).toContainText("The plot near the canal");

    await card.getByRole("button", { name: "Duplicate" }).click();
    const copy = page.getByTestId("setup-card").filter({ hasText: "Dash 30x10 copy" });
    await expect(copy).toBeVisible();

    await page.getByRole("button", { name: "Delete Dash 30x10 copy" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete" }).click();
    await expect(copy).toHaveCount(0);
    await expect(card).toBeVisible();

    // Opening a setup loads it into the designer.
    await card.getByRole("button", { name: "Open" }).click();
    await expect(page).toHaveURL(/\/farm$/);
    // The Farm tab opens on Sheds & land.
    await expect(page.getByRole("heading", { level: 1, name: "Sheds & land" })).toBeVisible();
    await expect(page.locator("header").getByText("Pune, Maharashtra")).toBeVisible();
  });

  test("a change made in one place is not lost to an older copy open in another", async ({ page, context }) => {
    await signUp(page);
    await configureSetup(page);
    await expectSaved(page);
    // The same farm changed on another device: a second browser's storage is played by the API itself.
    const token = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) ?? "{}").access_token as string, SESSION_KEY);
    const api = "http://localhost:5391/api/configurations";
    const headers = { Authorization: `Bearer ${token}` };
    const farm = (await (await context.request.get(api, { headers })).json()).configurations[0];
    const elsewhere = await context.request.put(`${api}/${farm.id}`, { headers, data: { config: { ...farm.config, shedCount: 4 } } });
    expect(elsewhere.ok()).toBe(true);

    await openSection(page, "Sheds & land");
    const size = page.getByTestId("properties-panel").getByRole("button", { name: "Size", exact: true });
    await size.click();
    const sheds = page.getByRole("spinbutton", { name: "Number of sheds" });
    await sheds.fill("2");
    await sheds.blur();
    await expect(page.getByText("This farm was changed on another device.")).toBeVisible({ timeout: 15_000 });
    await page.getByRole("button", { name: "Open the newest" }).click();
    await expect(sheds).toHaveValue("4");
    await expectSaved(page);
  });

  test("the dashboard's Design link opens the designer, and the menu leads back", async ({ page }) => {
    await signUp(page);
    await configureSetup(page);
    await page.getByRole("button", { name: /Settings|E2E Grower|EG/ }).first().click();
    await page.getByRole("menuitem", { name: "Dashboard" }).click();
    await expect(page).toHaveURL(/dashboard/);
    await page.getByRole("link", { name: "Design" }).first().click();
    await expect(page).toHaveURL(/\/farm\/sheds/);
  });
});
