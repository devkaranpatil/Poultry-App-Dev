import { expect, test } from "@playwright/test";
import { configureSetup, openPart, signUp, trackPageErrors } from "./helpers";

test.describe("3D scene", () => {
  // Regression: the dust particles were resized in place when the quality level changed while the
  // building was being resized, and WebGL then threw "Resizing buffer attributes is not supported"
  // on every frame (160+ errors from four resizes).
  test("resizing the building never breaks the render loop", async ({ page }) => {
    const errors = trackPageErrors(page);
    await signUp(page);
    await configureSetup(page);
    await expect(page.locator("canvas").first()).toBeVisible();

    await openPart(page, "Size");
    for (const [dimension, value] of [["length", "60"], ["length", "20"], ["width", "25"], ["length", "90"]]) {
      const field = page.locator(`#size-${dimension}`);
      await field.fill(value);
      await field.blur();
      await page.waitForTimeout(1200);
    }

    expect(errors.filter((message) => /WebGLAttributes|Resizing buffer/i.test(message))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test("all the land shows what each piece of ground is for", async ({ page }) => {
    const errors = trackPageErrors(page);
    await signUp(page);
    await page.evaluate(() => {
      const land = {
        areaSqm: 8000,
        reservedSqm: 3000,
        uses: [{ kind: "crop", areaSqm: 1200, crop: "maize" }, { kind: "pond", areaSqm: 500 }],
        parts: [{ kind: "lease", areaSqm: 1000 }],
      };
      const config = { length: 20, width: 7, eavesHeight: 2.4, ridgeHeight: 3.6, shedCount: 1, birdType: "broiler", housingSystem: "open-sided", state: "Maharashtra", district: "Pune", land };
      window.localStorage.setItem("farm.draft.v2", JSON.stringify(config));
    });
    await page.reload();
    await expect(page.locator("canvas").first()).toBeVisible();
    await page.getByTestId("view-menu").click();
    await page.getByTestId("view-land").click();

    const picture = page.getByTestId("farm-picture");
    await expect(picture.getByText("Maize: 1,200 sq m")).toBeVisible();
    await expect(picture.getByText("Leased ground: 1,000 sq m")).toBeVisible();
    await picture.getByRole("button", { name: "What is what" }).click();
    await expect(picture.getByRole("list", { name: "What is what" }).getByRole("listitem")).toHaveCount(4);
    expect(errors).toEqual([]);
  });
});
