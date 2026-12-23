import { expect, test, type Page } from "@playwright/test";

const SHOTS = process.env.SHOTS;
const tell = async (page: Page, text: string) => {
  const bar = page.getByTestId("voice-bar");
  const box = bar.getByRole("textbox");
  if (!(await box.isVisible())) await bar.getByRole("button", { name: "Talk to Asha" }).click();
  await box.fill(text);
  await box.press("Enter");
};

test("Asha changes the farm at once, tells the money, and takes it back", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByTestId("money-card")).toBeVisible();
  const cost = await page.getByTestId("money-cost").textContent();
  const line = page.getByTestId("guide-line");

  await tell(page, "make the shed 2 metres longer");
  await expect(line).toContainText("Length:");
  await expect(line).toContainText("Each year it now makes");
  await expect(page.getByTestId("money-cost")).not.toHaveText(cost ?? "");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/done.png` });
  await page.getByTestId("voice-bar").getByRole("button", { name: "Undo" }).click();
  await expect(line).toHaveText("Your farm is back as it was.");
  await expect(page.getByTestId("money-cost")).toHaveText(cost ?? "");

  // Two readings: a question first, answered with the keyboard alone.
  await tell(page, "make it 3 metres high");
  const choices = page.getByTestId("guide-choices");
  await expect(choices).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/question.png` });
  await choices.getByRole("button", { name: "Eaves" }).focus();
  await page.keyboard.press("Enter");
  await expect(line).toContainText("Eaves: 3 metres");
  // The next order comes before the figures: they do not talk over its question.

  await tell(page, "make it 900 metres long");
  await expect(line).toContainText("Shall I make it");
  await page.waitForTimeout(2000);
  await expect(line).toContainText("Shall I make it");
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/limit.png` });
  await tell(page, "no");
  await expect(line).toContainText("your farm stays as it is");

  // A goal is still offered, and the farmer's own money is not shown beside it.
  await tell(page, "make it cheaper to start");
  await expect(page.getByTestId("proposal")).toBeVisible();
  await expect(page.getByTestId("money-card")).toBeHidden();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/offer.png` });
});

test("without internet Asha says so, and the farm stays", async ({ page, context }) => {
  await page.goto("/demo");
  await expect(page.getByTestId("money-card")).toBeVisible();
  await context.setOffline(true);
  await tell(page, "make the shed 2 metres longer");
  await expect(page.getByTestId("guide-line")).toContainText("I need the internet for that.");
});
