import { expect, test } from "@playwright/test";
import { PASSWORD, answerQuestions, createAccount, loseSession, trackPageErrors, uniqueEmail } from "./helpers";

// Farms planned before planning needed an account are still on people's devices.
test("a farm kept on the device is saved to a new account", async ({ page }) => {
  const errors = trackPageErrors(page);
  await createAccount(page);
  await answerQuestions(page);
  await expect(page).toHaveURL(/\/start\/farm$/);
  const welcome = page.getByRole("region", { name: "This is your suggested farm" });
  await welcome.getByRole("button", { name: "Close" }).click();
  await expect(welcome).toHaveCount(0);
  await loseSession(page);

  await page.getByRole("button", { name: "Save to my account" }).click();
  const box = page.getByRole("dialog");
  await expect(box).toBeVisible();
  // The box opens on sign up; pick it anyway so the test does not depend on the default.
  await box.getByRole("tab", { name: "Sign Up" }).click();
  await box.getByLabel("Name").fill("E2E Grower");
  await box.getByLabel("Email").fill(uniqueEmail("guest-save"));
  await box.getByLabel("Password").fill(PASSWORD);
  await box.getByRole("button", { name: "Create account" }).click();

  await expect(page).toHaveURL(/\/farm$/);
  await expect(page.getByRole("link", { name: /Pune, Maharashtra/ })).toBeVisible();
  expect(errors).toEqual([]);
});
