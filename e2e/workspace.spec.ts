import { expect, test } from "@playwright/test";
import { SESSION_KEY, configureSetup, goToStep, logIn, openAdvisor, openResults, signUp, trackPageErrors } from "./helpers";

test.describe("workspace", () => {
  test("configure a poultry shed and get its figures", async ({ page }) => {
    const errors = trackPageErrors(page);
    await signUp(page);
    await configureSetup(page);

    // Header reflects the project; the journey says the figures are current (the figures are on the money steps).
    await expect(page.getByText("Pune, Maharashtra")).toBeVisible();
    await expect(page.getByTestId("journey-rail").getByText("Up to date")).toBeVisible();

    // The 3D viewer renders a WebGL canvas.
    await expect(page.locator("canvas").first()).toBeVisible();

    // The Cost step: headline figures in Indian rupee formatting and a plain summary.
    await openResults(page);
    await expect(page.getByText("Build cost")).toBeVisible();
    await expect(page.getByText(/₹\d+(\.\d+)? L/).first()).toBeVisible();
    await expect(page.getByTestId("in-short")).toContainText(/Building the shed for [\d,]+ birds costs about/);
    await expect(page.getByTestId("nabard-card")).toBeVisible();
    await expect(page.getByTestId("schemes-card").getByText("Not eligible").first()).toBeVisible();

    // Earnings: counting a subsidy changes the plain summary of what you pay back.
    await goToStep(page, "Earnings");
    const price = page.getByLabel("Live-bird price (₹/kg)", { exact: true });
    await price.fill("115");
    await expect(page.getByTestId("in-short")).toContainText("In a normal year you run");
    const summaryBefore = await page.getByTestId("in-short").textContent();
    await page.getByLabel("Subsidy counted (₹)", { exact: true }).fill("100000");
    await expect(page.getByTestId("in-short")).not.toHaveText(summaryBefore ?? "");
    await expect(page.getByTestId("batch-calendar")).toContainText("Batch 1");

    // Bank loan: a schedule for the whole tenure that follows the terms.
    await goToStep(page, "Loan");
    const loan = page.getByTestId("loan-panel");
    await expect(loan.getByText("Bank loan")).toBeVisible();
    await loan.getByText("Show details").click();
    await expect(loan.getByTestId("loan-years").getByRole("row")).toHaveCount(8);
    await loan.getByLabel("Repayment (years, with moratorium)").fill("5");
    await expect(loan.getByTestId("loan-years").getByRole("row")).toHaveCount(6);

    // Site and rules: heat stress and the siting checklist for the chosen district.
    await goToStep(page, "Site & rules");
    await expect(page.getByTestId("heat-stress")).toBeVisible();
    const siting = page.getByTestId("siting-checklist");
    await siting.getByRole("checkbox").first().click();
    await expect(siting.getByText(/item\(s\) not confirmed yet|All confirmed/)).toBeVisible();

    // The advisor opens from "More options", docked beside the step, and explains it needs the model (the e2e
    // backend runs without one). Escape closes it and focus goes back to the menu.
    await expect(page.getByTestId("advisor-launcher")).toHaveCount(0);
    const chat = await openAdvisor(page);
    await expect(chat.getByText("AI advisor isn't set up yet")).toBeVisible();
    await expect(page.getByTestId("step-site")).toBeVisible();
    await chat.getByRole("button", { name: "Close advisor" }).focus();
    await page.keyboard.press("Escape");
    await expect(chat).toBeHidden();
    await expect(page.getByTestId("workspace-menu")).toBeFocused();

    // Designing the shed needs no advisor: it is not in the menu on the Design step.
    await goToStep(page, "Design");
    await page.getByTestId("workspace-menu").click();
    await expect(page.getByRole("menuitem", { name: /How it works/ })).toBeVisible();
    await expect(page.getByTestId("ask-advisor")).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(page.getByTestId("money-ask")).toHaveCount(0);

    // The money steps carry a small ask box in the corner; a question typed there opens the advisor.
    await goToStep(page, "Cost");
    const askBox = page.getByTestId("money-ask");
    await expect(askBox).toBeVisible();
    await askBox.getByRole("textbox").fill("Why does it not pay back?");
    await askBox.getByRole("button", { name: "Send" }).click();
    await expect(page.getByTestId("advisor-panel")).toBeVisible();
    await expect(askBox).toBeHidden();

    expect(errors).toEqual([]);
  });

  test("export a PDF report and an Excel workbook", async ({ page }) => {
    await signUp(page);
    await configureSetup(page, "Goa", "North Goa");

    // The AI summary is optional: without the model it says so and lets you skip straight to the report.
    await goToStep(page, "AI summary");
    await expect(page.getByText("AI advisor isn't set up yet")).toBeVisible();
    await page.getByRole("button", { name: "Skip, go to the report" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Report" })).toBeVisible();
    await expect(page.getByTestId("report-summary-status")).toContainText("No AI summary in this report");

    for (const [button, extension] of [
      ["Download PDF", ".pdf"],
      ["Download Excel", ".xlsx"],
    ] as const) {
      const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: button }).click()]);
      expect(download.suggestedFilename()).toMatch(new RegExp(`^farm-north-goa-\\d{4}-\\d{2}-\\d{2}\\${extension}$`));
      const path = await download.path();
      expect(path).toBeTruthy();
    }
  });

  test("restore the draft after reload", async ({ page }) => {
    await signUp(page);
    await configureSetup(page, "Kerala", "Ernakulam");
    await page.reload();
    await expect(page.getByText("Ernakulam, Kerala")).toBeVisible();
    await expect(page.getByText("Up to date")).toBeVisible();
    await expect(page.getByText("4 of 4 done")).toBeVisible();
  });

  test("save two setups and compare them", async ({ page }) => {
    await signUp(page);
    await configureSetup(page);

    await page.getByRole("button", { name: "Saved setups" }).click();
    const name = page.getByRole("textbox", { name: "Configuration name" });
    await name.fill("Pune 14x7");
    await page.getByRole("button", { name: "Save to my account" }).click();
    await expect(page.getByText("Pune 14x7").first()).toBeVisible();
    await page.keyboard.press("Escape");

    // Change the footprint, then save a second variant.
    await page.getByTestId("properties-panel").getByRole("button", { name: "Size", exact: true }).click();
    const length = page.getByRole("spinbutton", { name: "Length (m)" });
    await length.fill("28");
    await length.blur();
    await expect(page.getByText("Up to date")).toBeVisible();
    await page.getByRole("button", { name: "Saved setups" }).click();
    await name.fill("Pune 28x7");
    await page.getByRole("button", { name: "Save to my account" }).click();
    await expect(page.getByText("Pune 28x7").first()).toBeVisible();

    await page.getByRole("checkbox", { name: /Pune 14x7/ }).click();
    await page.getByRole("checkbox", { name: /Pune 28x7/ }).click();
    await page.getByRole("button", { name: /Compare \(2\)/ }).click();
    await expect(page.getByRole("heading", { name: "Compare setups" })).toBeVisible();
    // Different sizes have different costs, so exactly one is marked best.
    await expect(page.getByRole("row", { name: /Capital cost/ }).getByText("Best")).toHaveCount(1);
  });

  test("a share link opens the same setup for another user", async ({ page, browser }) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await signUp(page);
    await configureSetup(page, "Punjab", "Ludhiana");
    await page.getByRole("button", { name: "Share" }).click();
    const link = await page.evaluate(() => navigator.clipboard.readText());
    expect(link).toMatch(/\/visualizer\?setup=/);

    // A second, signed-out visitor follows the link and logs in.
    const other = await browser.newContext();
    const visitor = await other.newPage();
    const email = await signUp(visitor);
    await visitor.getByRole("button", { name: /Settings|E2E Grower|EG/ }).first().click();
    await visitor.getByRole("menuitem", { name: /Log out|Logout/i }).click();
    // Log out clears the stored session in the background; follow the link only once it is gone.
    await expect.poll(() => visitor.evaluate((key) => window.localStorage.getItem(key), SESSION_KEY)).toBeNull();
    await visitor.goto(link);
    await expect(visitor).toHaveURL(/\/login/);
    await logIn(visitor, email);
    await expect(visitor.getByText("Ludhiana, Punjab")).toBeVisible();
    await other.close();
  });
});
