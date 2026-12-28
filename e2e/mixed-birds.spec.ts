import { expect, test, type Page } from "@playwright/test";
import { configureSetup, expectSaved, goToPath, openPart, signUp, trackPageErrors } from "./helpers";

const tell = async (page: Page, text: string) => {
  const bar = page.getByTestId("voice-bar");
  const box = bar.getByRole("textbox");
  if (!(await box.isVisible())) await bar.getByRole("button", { name: "Talk to Asha" }).click();
  await box.fill(text);
  await box.press("Enter");
};
const line = (page: Page) => page.getByTestId("guide-line");
const shedsIn3D = (page: Page) =>
  page.evaluate(() => {
    const scene = (window as unknown as { __farmScene?: { getObjectByName: (name: string) => { position: { x: number } } | undefined } }).__farmScene;
    // The broilers' house is h1, the layers' h2.
    return ["h1", "h2"].map((house) => scene?.getObjectByName(`other-shed-${house}`)?.position.x ?? null);
  });

test("layers get their own shed by voice, are saved with the farm, and are paid for in every figure", async ({ page }) => {
  test.slow();
  const errors = trackPageErrors(page);
  await signUp(page);
  await configureSetup(page, "Maharashtra", "Nagpur");
  const alone = await page.getByTestId("money-cost").innerText();

  await tell(page, "add 500 layers");
  await page.getByTestId("guide-choices").getByRole("button", { name: "Layers in cages" }).click();
  await expect(line(page)).toContainText("I added a shed for Layers in cages.");
  await expect(line(page)).toContainText("more to start");
  await expect(page.getByTestId("money-cost")).not.toHaveText(alone);
  const both = await page.getByTestId("money-cost").innerText();

  // The broiler shed stands 100 feet off; its name on the model opens it, and the money stays the farm's.
  await expect.poll(async () => (await shedsIn3D(page))[0]).toBeLessThan(-30);
  await tell(page, "show the broilers");
  await expect(line(page)).toContainText("Here are the sheds for Broiler.");
  await expect.poll(() => shedsIn3D(page)).toEqual([null, expect.any(Number)]);
  await expect(page.getByTestId("shed-switch").getByRole("button", { name: /Broiler/ })).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByTestId("money-cost")).toHaveText(both);
  await page.screenshot({ path: test.info().outputPath("farm.png") });

  await expectSaved(page);
  await page.reload();
  // Two houses and "Add a house".
  await expect(page.getByTestId("shed-switch").getByRole("button")).toHaveCount(3);

  await goToPath(page, "/farm/pay");
  await expect(page.getByTestId("whole-farm").getByRole("row")).toHaveCount(4);
  await page.screenshot({ path: test.info().outputPath("pay.png"), fullPage: true });
  await goToPath(page, "/farm/money/cost");
  await expect(page.getByTestId("whole-farm")).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("cost.png"), fullPage: true });
  await goToPath(page, "/farm/money/risk");
  await expect(page.getByTestId("in-short")).toContainText("%");

  await goToPath(page, "/farm");
  await openPart(page, "Birds");
  await page.screenshot({ path: test.info().outputPath("birds.png") });
  await page.getByRole("button", { name: "Remove Layers in cages" }).click();
  await expect(page.getByTestId("shed-switch")).toHaveCount(0);
  await expect(page.getByTestId("money-cost")).toHaveText(alone);
  await page.getByTestId("viewport-undo").click();
  await expect(page.getByTestId("shed-switch").getByRole("button")).toHaveCount(3);
  expect(errors).toEqual([]);
});
