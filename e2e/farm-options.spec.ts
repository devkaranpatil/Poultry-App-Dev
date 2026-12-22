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
  // Side by side, a column each; tapping one builds it on the stage.
  const column = (kind: string) => page.locator(`[data-farm="${kind}"]`);
  const birds = column("asked").filter({ hasText: "Birds" });
  await expect(birds).toContainText("5,");
  await expect(column("contract").filter({ hasText: "A company pays you a fixed rate" })).toBeVisible();
  await cards.filter({ hasText: "Safer income" }).click();
  await expect(page.getByTestId("result-3d")).toHaveAttribute("data-farming", "contract");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await cards.filter({ hasText: "What you asked for" }).click();
  await expect(page.getByTestId("result-3d")).toHaveAttribute("data-farming", "independent");
  const length = await page.getByTestId("result-3d").getAttribute("data-length");
  const before = await birds.textContent();
  await page.getByRole("button", { name: "Talk to Asha" }).click();
  await page.getByRole("textbox", { name: BOX }).fill("I want 3000 birds");
  await page.getByRole("button", { name: "Send" }).click();
  const offer = page.getByTestId("proposal").first();
  await expect(offer).toBeVisible();
  // The changed farm is built on the stage, and nothing changes until the farmer takes it.
  await expect(page.getByText("With your change").first()).toBeVisible();
  await expect(page.getByTestId("result-3d")).not.toHaveAttribute("data-length", length ?? "");
  expect(await birds.textContent()).toBe(before);
  await offer.getByRole("button", { name: /^Use this/ }).click();
  await expect(column("asked").filter({ hasText: "Changed the way you asked" })).toBeVisible();
  await expect(birds).toContainText("3,0");
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(birds).toHaveText(before ?? "");

  await page.getByRole("textbox", { name: BOX }).fill("I want 3000 birds");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(offer).toBeVisible();
  await page.getByRole("textbox", { name: BOX }).fill("yes");
  await page.getByRole("button", { name: "Send" }).click();
  await expect(offer).toBeHidden();
  await page.getByRole("button", { name: "Open this farm: What you asked for" }).click();
  await expect(page).toHaveURL(/\/farm$/);
  await expect(page.getByRole("group", { name: "Birds" })).toContainText("3,0");
  expect(errors).toEqual([]);
});

test("inside a farm: big buttons, and a guide who shows the changed farm", async ({ page }) => {
  const errors = trackPageErrors(page);
  await page.goto("/demo");
  const birds = page.getByRole("group", { name: "Birds" });
  const year = page.getByTestId("quick-year");
  const before = await year.textContent();
  for (let i = 0; i < 4; i += 1) await birds.getByRole("button", { name: "Birds: more" }).click();
  await expect(year).not.toHaveText(before ?? "", { timeout: 15000 });

  const bar = page.getByTestId("voice-bar");
  await bar.getByRole("button", { name: "Talk to Asha" }).click();
  await bar.getByRole("textbox", { name: BOX }).fill("What if I do contract farming?");
  await bar.getByRole("button", { name: "Send" }).click();
  const offer = bar.getByTestId("proposal");
  await expect(offer).toContainText("Showing on your 3D farm");
  await offer.getByRole("button", { name: /^Use this/ }).click();
  await expect(bar.getByTestId("guide-line")).toContainText("Done. I changed your farm.");
  await expect(year).toContainText("Profit a year", { timeout: 15000 });
  await bar.getByRole("button", { name: "Undo" }).click();
  await expect(year).toContainText("Loss a year", { timeout: 15000 });
  // It opens what it is asked for.
  await bar.getByRole("textbox", { name: BOX }).fill("show me the water");
  await bar.getByRole("button", { name: "Send" }).click();
  await expect(page).toHaveURL(/\/demo\/water$/);
  expect(errors).toEqual([]);
});
