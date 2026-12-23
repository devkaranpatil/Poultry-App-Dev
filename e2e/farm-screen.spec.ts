import { expect, test } from "@playwright/test";
import { trackPageErrors } from "./helpers";

test("the farm can be changed with the keyboard alone", async ({ page }) => {
  await page.goto("/demo");
  await expect(page.getByTestId("money-card")).toBeVisible();
  const length = page.getByRole("spinbutton", { name: "Length (m)" });
  const before = Number(await length.inputValue());
  await page.getByRole("button", { name: "More: Length (m)" }).focus();
  await page.keyboard.press("Enter");
  await expect(length).toHaveValue(String(before + 1));
  await expect(page.getByTestId("money-change")).toBeVisible();

  await page.locator("#part-roof").focus();
  await page.keyboard.press("Enter");
  const editor = page.getByTestId("part-editor");
  await editor.getByRole("radio", { name: "Gable" }).focus();
  // Held until the focus has moved, however slow the 3D view is: the choice follows it only while the key is down.
  await page.keyboard.down("ArrowRight");
  await expect(editor.getByRole("radio", { name: "Monitor" })).toBeFocused();
  await page.keyboard.up("ArrowRight");
  await expect(editor.getByRole("radio", { name: "Monitor" })).toBeChecked();
  await page.keyboard.press("Escape");
  await expect(editor).toHaveCount(0);
  await expect(page.locator("#part-roof")).toBeFocused();

  await page.getByTestId("view-menu").focus();
  await page.keyboard.press("Enter");
  const time = page.getByTestId("view-panel").getByRole("slider", { name: "Time of day" });
  await time.press("End");
  await expect(page.getByTestId("view-menu")).toHaveAttribute("data-phase", "night");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("view-panel")).toHaveCount(0);
});

test("without 3D the drawing stands in and everything else works", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, kind: string, ...rest: unknown[]) {
      return /webgl/.test(kind) ? null : Reflect.apply(original, this, [kind, ...rest]);
    } as typeof original;
  });
  await page.goto("/demo");
  await expect(page.getByRole("img", { name: /open-sided poultry shed/ })).toBeVisible();
  const length = page.getByRole("spinbutton", { name: "Length (m)" });
  const before = await length.inputValue();
  await page.getByRole("button", { name: "More: Length (m)" }).click();
  await expect(length).not.toHaveValue(before);
  await page.getByTestId("viewport-undo").click();
  await expect(length).toHaveValue(before);
  await page.locator("#part-roof").click();
  await expect(page.getByTestId("part-editor")).toBeVisible();
});

test("the trial addresses lead to the real pages", async ({ page }) => {
  const errors = trackPageErrors(page);
  await page.goto("/new/farm/pay");
  await expect(page).toHaveURL(/\/demo$/);
  await page.goto("/new");
  await expect(page).toHaveURL(/localhost:\d+\/$/);
  expect(errors).toEqual([]);
});
