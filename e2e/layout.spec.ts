import { expect, test, type Page } from "@playwright/test";
import { configureSetup, goToPath, goToStep, openSavedSetups, openSection, signUp, trackPageErrors } from "./helpers";

const SHOTS = "test-results/layout";

async function noHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
}

test.describe("layout", () => {
  test("design, results and dashboard fit the screen without overflow", async ({ page, isMobile }) => {
    test.skip(isMobile, "the mobile project has its own spec");
    const errors = trackPageErrors(page);
    await signUp(page);
    await configureSetup(page);
    await expect(page.getByTestId("scene-canvas")).toHaveAttribute("data-build-stage", "6", { timeout: 30_000 });
    await page.waitForTimeout(1500);

    // The Farm tab: the sections, the model and the open section's panel side by side.
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOTS}/design.png` });

    await openSection(page, "Sheds & land");
    await page.getByRole("button", { name: "Roof", exact: true }).click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${SHOTS}/design-editing.png` });

    for (const step of ["Site & rules", "Cost", "Earnings", "Loan", "Risk", "AI summary", "Report"]) {
      await goToStep(page, step);
      await noHorizontalOverflow(page);
      await page.screenshot({ path: `${SHOTS}/step-${step.replace(/\W+/g, "-").toLowerCase()}.png` });
    }

    // Asking the AI lives on each section; it opens in the page, not over it.
    await goToPath(page, "/farm/sheds");
    await page.getByRole("button", { name: "Ask AI about this" }).click();
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOTS}/ask-ai.png` });

    await goToStep(page, "Design");
    await openSavedSetups(page);
    await page.getByRole("textbox", { name: "Configuration name" }).fill("Pune broiler shed");
    await page.getByRole("button", { name: "Save to my account" }).click();
    await expect(page.getByText("Pune broiler shed").first()).toBeVisible();
    await page.keyboard.press("Escape");

    await page.goto("/dashboard");
    await expect(page.getByTestId("setup-cost")).toContainText("₹");
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOTS}/dashboard.png`, fullPage: true });
    expect(errors).toEqual([]);
  });

  test("the designer and dashboard work on a phone", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout only");
    await signUp(page);
    await configureSetup(page, "Maharashtra", "Pune", { waitForResults: false });
    await expect(page.getByTestId("scene-canvas")).toHaveAttribute("data-build-stage", "6", { timeout: 30_000 });
    await page.waitForTimeout(1500);
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOTS}/mobile-design.png` });

    // Tapping a part on the model (here through the editor hook) opens its section below, the only editor on screen.
    await page.evaluate(() => (window as unknown as { __farmEditor: { select: (part: string) => void } }).__farmEditor.select("roof"));
    await expect(page.getByRole("heading", { level: 1, name: "Sheds & land" })).toBeVisible();
    await expect(page.getByTestId("part-editor")).toHaveAttribute("data-part", "roof");
    await expect(page.getByTestId("properties-panel")).toHaveCount(1);
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOTS}/mobile-design-editing.png` });

    await page.goto("/dashboard");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await noHorizontalOverflow(page);
    await page.screenshot({ path: `${SHOTS}/mobile-dashboard.png`, fullPage: true });
  });
});
