import { expect, test, type Page } from "@playwright/test";

const SHOTS = process.env.SHOTS;
const tell = async (page: Page, text: string) => {
  const bar = page.getByTestId("voice-bar");
  const box = bar.getByRole("textbox");
  if (!(await box.isVisible())) await bar.getByRole("button", { name: "Talk to Asha" }).click();
  await box.fill(text);
  await box.press("Enter");
};
const open = async (page: Page) => {
  await page.goto("/demo");
  await expect(page.getByTestId("money-card")).toBeVisible();
};

test("a goal: two questions at most, farms to choose from, and bargaining over them", async ({ page }) => {
  await open(page);
  const line = page.getByTestId("guide-line");
  const card = page.getByTestId("proposal");
  await tell(page, "I want to earn 50000 a month");
  await expect(line).toHaveText("How much money can you start with, your own and a loan together?");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/goal-question.png` });
  await page.getByTestId("guide-choices").getByRole("button", { name: "I don't know" }).click();
  // Land is asked for only when a farm needs more of it.
  await expect(card.or(line.filter({ hasText: "How much land" })).first()).toBeVisible();
  if (!(await card.isVisible())) await tell(page, "5 acres");
  await expect(card).toBeVisible();
  await expect(card).toContainText("Profit a month");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/goal-offer.png` });

  const first = await card.getAttribute("aria-label");
  await tell(page, "too costly");
  await expect(line).not.toContainText("Showing");
  await expect(card).toBeVisible();
  await tell(page, "no cages");
  await expect(card).toBeVisible();
  await expect(card).not.toHaveAttribute("aria-label", /cage/i);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/goal-bargain.png` });
  expect(first).not.toBeNull();

  await tell(page, "yes");
  await expect(line).toContainText("I changed your farm");
  await page.getByTestId("voice-bar").getByRole("button", { name: "Undo" }).click();
  await expect(line).toHaveText("Your farm is back as it was.");
});

test("a farm that is not liked: Asha asks what is wrong", async ({ page }) => {
  await open(page);
  await tell(page, "I don't like this farm");
  await expect(page.getByTestId("guide-line")).toHaveText("What is wrong with it?");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/what-wrong.png` });
  await page.getByTestId("guide-choices").getByRole("button", { name: "The cost" }).click();
  await expect(page.getByTestId("proposal")).toBeVisible();
});
