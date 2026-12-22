import { expect, test } from "@playwright/test";
import { answerQuestions, createAccount, trackPageErrors } from "./helpers";

// The real planner and the real bargaining answer these: no mocks.
const BOX = "What should change?";

test("choose from the farms offered, bargain, take the change, undo it, and open the farm", async ({ page }) => {
  const errors = trackPageErrors(page);
  await createAccount(page);
  await answerQuestions(page, { birds: "5000" });
  await expect(page.getByRole("heading", { level: 1, name: "Choose your farm" })).toBeVisible();
  const cards = page.getByTestId("farm-option");
  await expect(cards).toHaveCount(3);
  const asked = page.getByRole("article", { name: "What you asked for" });
  await expect(asked).toContainText("5,");
  const safer = page.getByRole("article", { name: "Safer income" });
  // Pointing at a card lifts it and opens its compromise; choosing it takes a tap.
  await safer.hover();
  await expect(safer).toHaveAttribute("data-active", "true");
  await expect(safer).toHaveAttribute("data-picked", "false");
  await safer.getByRole("heading", { level: 2 }).click();
  await expect(safer).toHaveAttribute("data-picked", "true");
  await expect(safer.getByText("A company pays you a fixed rate")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await asked.getByRole("heading", { level: 2 }).click();
  const before = await asked.locator("dl").textContent();
  await page.getByRole("textbox", { name: BOX }).fill("I want 3000 birds");
  await page.getByRole("button", { name: "Send" }).click();
  const offer = page.getByTestId("proposal").first();
  await expect(offer).toBeVisible();
  // Nothing changes until the farmer takes it.
  expect(await asked.locator("dl").textContent()).toBe(before);
  await offer.getByRole("button", { name: /^Use this/ }).click();
  await expect(asked).toContainText("Changed the way you asked");
  await expect(asked.locator("dl")).toContainText("3,0");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(asked.locator("dl")).toHaveText(before ?? "");

  await offer.getByRole("button", { name: /^Use this/ }).click();
  await asked.getByRole("button", { name: /^Open this farm/ }).click();
  await expect(page).toHaveURL(/\/start\/farm$/);
  await expect(page.getByRole("group", { name: "Birds" })).toContainText("3,0");
  expect(errors).toEqual([]);
});

test("inside a farm: big buttons, named parts and the assistant", async ({ page }) => {
  const errors = trackPageErrors(page);
  await page.goto("/demo");
  const birds = page.getByRole("group", { name: "Birds" });
  const year = page.getByTestId("quick-year");
  const before = await year.textContent();
  for (let i = 0; i < 4; i += 1) await birds.getByRole("button", { name: "Birds: more" }).click();
  await expect(year).not.toHaveText(before ?? "", { timeout: 15000 });

  await page.getByRole("button", { name: "Ask and change" }).click();
  const panel = page.getByRole("region", { name: "Farm assistant" });
  await panel.getByRole("button", { name: "What if I do contract farming?" }).click();
  await panel.getByRole("button", { name: /^Use this/ }).first().click();
  await expect(panel.getByText("Done. I changed your farm.")).toBeVisible();
  await expect(year).toContainText("Profit a year", { timeout: 15000 });
  await panel.getByRole("button", { name: "Undo" }).click();
  await expect(year).toContainText("Loss a year", { timeout: 15000 });
  await panel.getByRole("button", { name: "Close the assistant" }).click();
  expect(errors).toEqual([]);
});
