import { expect, test } from "@playwright/test";
import { createAccount, trackPageErrors } from "./helpers";

test("the guide plans a farm from typed answers and stays on the next pages", async ({ page }) => {
  const errors = trackPageErrors(page);
  await createAccount(page);
  await page.goto("/dashboard");
  await expect(page.getByRole("region", { name: "Asha, your guide" })).toContainText("I am Asha");
  await page.getByRole("link", { name: "Plan it with me" }).first().click();
  const line = page.getByTestId("guide-line");
  await expect(line).toContainText("Which district and state is your farm in?");
  // The guide is a picture that loads, not an empty circle.
  const face = page.getByTestId("guide-person").first().locator('img[data-face="rest"]');
  await expect.poll(() => face.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);

  const answer = async (text: string) => {
    await page.getByRole("textbox", { name: "Or type your answer" }).fill(text);
    await page.getByRole("button", { name: "Send answer" }).click();
  };
  await answer("Nashik, Maharashtra");
  await expect(line).toContainText("Nashik. Good.");
  await answer("broiler meat");
  await expect(line).toContainText("How many birds");
  await answer("5000 birds");
  await expect(page.getByRole("heading", { name: "How much land do you have?" })).toBeVisible();
  // The board keeps what was said.
  await expect(page.getByRole("complementary", { name: "Your farm" })).toContainText("5,000 birds");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await answer("skip");
  await expect(page.getByRole("heading", { level: 1, name: "Choose your farm" })).toBeVisible();
  await expect(page.getByTestId("farm-option").first()).toBeVisible();

  // Choosing another guide lasts.
  await page.getByRole("button", { name: "Talk to Asha" }).click();
  await page.getByRole("button", { name: "Guide and voice" }).click();
  await page.getByRole("button", { name: "Ravi" }).click();
  await page.keyboard.press("Escape");
  await page.goto("/dashboard");
  await expect(page.getByRole("region", { name: "Ravi, your guide" })).toContainText("I am Ravi");
  expect(errors).toEqual([]);
});
