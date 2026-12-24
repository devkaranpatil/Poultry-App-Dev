import { expect, test, type Page } from "@playwright/test";
import { configureSetup, expectSaved, signUp, trackPageErrors } from "./helpers";

const tell = async (page: Page, text: string) => {
  const bar = page.getByTestId("voice-bar");
  const box = bar.getByRole("textbox");
  if (!(await box.isVisible())) await bar.getByRole("button", { name: "Talk to Asha" }).click();
  await box.fill(text);
  await box.press("Enter");
};
const line = (page: Page) => page.getByTestId("guide-line");

test("Asha saves this farm, starts another, and opens the first one again", async ({ page }) => {
  test.slow(); // two farms, each with its 3D view
  const errors = trackPageErrors(page);
  await signUp(page);
  await configureSetup(page, "Maharashtra", "Nagpur");
  await expectSaved(page);

  // Changed, and the account cannot be reached: she stays.
  await page.route("**/api/configurations**", (route) => route.abort("connectionrefused"));
  await tell(page, "make the shed 2 metres longer");
  await expect(line(page)).toContainText("Length:");
  await tell(page, "start another farm");
  await expect(line(page)).toContainText("So I stay on this farm for now.");
  await expect(page).toHaveURL(/\/farm(\/\w+)?$/);
  const size = await page.getByTestId("farm-picture").getAttribute("data-size");

  await page.unroute("**/api/configurations**");
  await tell(page, "start another farm");
  await expect(page).toHaveURL(/\/start$/);

  // A second farm, then back to the first by its name, as it was left.
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Build it myself" }).first().click();
  await configureSetup(page, "Maharashtra", "Pune");
  await expectSaved(page);
  await tell(page, "open my Nagpur farm");
  await expect(page.getByRole("link", { name: "Nagpur, Maharashtra" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByTestId("farm-picture")).toHaveAttribute("data-size", size!);
  expect(errors.filter((error) => !/ERR_CONNECTION_REFUSED/.test(error))).toEqual([]);
});

test("on the demo she opens one part, and offers an account for a farm of one's own", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByTestId("money-card")).toBeVisible();
  await tell(page, "show me the roof");
  await expect(page.getByTestId("part-editor")).toHaveAttribute("data-part", "roof");
  await tell(page, "show me the side walls");
  await expect(page.getByTestId("part-editor")).toHaveAttribute("data-part", "sideWalls");
  // One step back closes the part, however many were opened.
  await page.goBack();
  await expect(page).toHaveURL(/\/demo$/);
  await tell(page, "start another farm");
  await page.getByTestId("guide-choices").getByRole("button", { name: "Sign up to plan your own" }).click();
  await expect(page).toHaveURL(/\/signup$/);
});
