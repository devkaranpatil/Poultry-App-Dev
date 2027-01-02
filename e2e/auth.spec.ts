import { expect, test } from "@playwright/test";
import { API_URL, MOCK_AUTH_URL, PASSWORD, SESSION_KEY, logIn, signUp, trackPageErrors, uniqueEmail } from "./helpers";

async function signOutLocally(page: import("@playwright/test").Page) {
  await page.evaluate((key) => window.localStorage.removeItem(key), SESSION_KEY);
  await page.goto("/login");
}

test.describe("authentication", () => {
  test("signed-out visitors are sent to login", async ({ page }) => {
    await page.goto("/farm/sheds");
    await expect(page).toHaveURL(/\/login/);
  });

  test("a wrong password shows an error", async ({ page }) => {
    const email = await signUp(page, uniqueEmail("wrongpw"));
    await signOutLocally(page);
    await logIn(page, email, "not-the-password");
    await expect(page.getByText("Wrong email or password. Check both and try again.")).toBeVisible();
  });

  test("the session survives a reload and ends on sign out", async ({ page }) => {
    await signUp(page, uniqueEmail("session"));
    await page.reload();
    await expect(page.getByRole("button", { name: /Use recommended/i })).toBeVisible();
    await expect(page).toHaveURL(/\/farm$/);

    await page.goto("/account");
    await page.getByRole("button", { name: "Logout" }).first().click();
    // signOut is async; navigating before it clears the stored session keeps the user signed in.
    await expect.poll(() => page.evaluate((key) => window.localStorage.getItem(key), SESSION_KEY)).toBeNull();
    await page.goto("/farm/sheds");
    await expect(page).toHaveURL(/\/login/);
  });

  test("the backend accepts the Supabase session for saved setups", async ({ page }) => {
    await signUp(page, uniqueEmail("backend"));
    const token = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}").access_token, SESSION_KEY);
    expect(token).toBeTruthy();
    const api = await page.request.get(`${API_URL}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
    expect(api.status()).toBe(200);
    const rejected = await page.request.get(`${API_URL}/api/auth/me`, { headers: { Authorization: "Bearer forged-token" } });
    expect(rejected.status()).toBe(401);
  });

  /** Waits for the email: the code is there only once the server has handled the request. */
  const emailedCode = async (page: import("@playwright/test").Page, email: string) => {
    let code = "";
    await expect(async () => {
      const response = await page.request.get(`${MOCK_AUTH_URL}/__test/emailed-code?email=${encodeURIComponent(email)}`);
      expect(response.ok()).toBe(true);
      code = (await response.json()).code;
    }).toPass({ timeout: 15_000 });
    return code;
  };

  test("a new account types the emailed code in a popup, without leaving the page", async ({ page }) => {
    const email = uniqueEmail("needs-code");
    await page.goto("/signup");
    await page.getByLabel("Name").fill("E2E Grower");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    const popup = page.getByRole("dialog", { name: "Check your email" });
    await expect(popup).toContainText(email);
    await expect(page).toHaveURL(/\/signup$/);
    await popup.getByLabel("Code from the email").fill("000000");
    await popup.getByRole("button", { name: "Confirm" }).click();
    await expect(popup.getByRole("alert")).toContainText("wrong or has expired");

    // Closing it loses nothing: signing in brings it back, and it can send a new code.
    await popup.getByRole("button", { name: "Close" }).click();
    await logIn(page, email);
    await expect(popup).toBeVisible();
    await popup.getByRole("button", { name: "Send a new code" }).click();
    await expect(popup.getByRole("status")).toContainText("Sent.");
    await popup.getByLabel("Code from the email").fill(await emailedCode(page, email));
    await popup.getByRole("button", { name: "Confirm" }).click();
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("a forgotten password is reset in a popup with the emailed code", async ({ page }) => {
    const email = await signUp(page, uniqueEmail("popup-reset"));
    await signOutLocally(page);
    await page.getByRole("button", { name: "Forgot password?" }).click();
    const popup = page.getByRole("dialog", { name: "Reset password" });
    await popup.getByLabel("Email").fill(email);
    await popup.getByRole("button", { name: "Send the code" }).click();
    await popup.getByLabel("Code from the email").fill(await emailedCode(page, email));
    await popup.getByLabel("New password").fill("brand-new-pass-2");
    await popup.getByRole("button", { name: "Save and sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("an emailed code signs in without the password, and an unknown address gets the same answer", async ({ page }) => {
    const email = await signUp(page, uniqueEmail("by-code"));
    await signOutLocally(page);
    const popup = page.getByRole("dialog", { name: "Sign in with a code" });
    const ask = async (address: string) => {
      await page.getByRole("button", { name: "Email me a sign-in code" }).click();
      await popup.getByLabel("Email").fill(address);
      await popup.getByRole("button", { name: "Send the code" }).click();
      await expect(popup.getByRole("status")).toHaveText("If that email has an account, a code is on its way.");
    };
    await ask(uniqueEmail("nobody"));
    await popup.getByRole("button", { name: "Close" }).click();
    await ask(email);
    await popup.getByLabel("Code from the email").fill("000000");
    await popup.getByRole("button", { name: "Sign in" }).click();
    await expect(popup.getByRole("alert")).toContainText("wrong or has expired");
    await popup.getByLabel("Code from the email").fill(await emailedCode(page, email));
    await popup.getByRole("button", { name: "Sign in" }).click();
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("log-in and sign-up offer Google, and say so when it is switched off", async ({ page }) => {
    await page.route("**/auth/v1/settings", (route) => route.fulfill({ json: { external: { google: false } } }));
    for (const path of ["/login", "/signup"]) {
      await page.goto(path);
      await expect(page.getByRole("button", { name: /Continue with/ })).toHaveText(["Continue with Google"]);
      await page.getByRole("button", { name: "Continue with Google" }).click();
      await expect(page.getByRole("alert")).toContainText("isn't ready yet");
      await expect(page).toHaveURL(new RegExp(`${path}$`));
    }
  });

  test("reset a forgotten password and sign in with the new one", async ({ page }) => {
    const email = await signUp(page, uniqueEmail("reset"));
    await signOutLocally(page);

    await page.goto("/forgot-password");
    await page.getByRole("dialog").getByLabel("Email").fill(email);
    await page.getByRole("button", { name: "Send the code" }).click();
    await expect(page.getByRole("status")).toContainText("a code is on its way");

    // Supabase would email this link; the mock lets the test pick it up instead.
    const { code } = await (await page.request.get(`${MOCK_AUTH_URL}/__test/recovery-code?email=${encodeURIComponent(email)}`)).json();
    await page.goto(`/reset-password?code=${code}`);
    await page.getByLabel("New password").fill("brand-new-pass-1");
    await page.getByLabel("Confirm password").fill("brand-new-pass-1");
    await page.getByRole("button", { name: "Update password" }).click();
    await expect(page.getByText("Your password has been updated.")).toBeVisible();

    await signOutLocally(page);
    await logIn(page, email, PASSWORD);
    await expect(page.getByText("Wrong email or password. Check both and try again.")).toBeVisible();
    await logIn(page, email, "brand-new-pass-1");
    await expect(page).toHaveURL(/\/dashboard/);
  });

  test("a reset page opened without the emailed link explains the problem", async ({ page }) => {
    await page.goto("/reset-password");
    await expect(page.getByRole("alert")).toContainText("invalid or has expired");
  });

  test("sign in with Google from the login page", async ({ page }) => {
    const errors = trackPageErrors(page);
    await page.request.post(`${MOCK_AUTH_URL}/__test/google-email`, { data: { email: uniqueEmail("google") } });
    await page.goto("/login");
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    expect(errors).toEqual([]);

    await page.goto("/account");
    await expect(page.getByText("Google Grower").first()).toBeVisible();
  });

  test("Google sign-in returns to the page the visitor wanted", async ({ page }) => {
    await page.request.post(`${MOCK_AUTH_URL}/__test/google-email`, { data: { email: uniqueEmail("google-back") } });
    await page.goto("/account");
    await expect(page).toHaveURL(/\/login/);
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect(page).toHaveURL(/\/account/);
  });

  test("a Google sign-in creates the matching app profile on the backend", async ({ page }) => {
    const email = uniqueEmail("google-again");
    await page.request.post(`${MOCK_AUTH_URL}/__test/google-email`, { data: { email } });
    await page.goto("/login");
    await page.getByRole("button", { name: "Continue with Google" }).click();
    await expect(page).toHaveURL(/\/dashboard/);
    const token = await page.evaluate((key) => JSON.parse(window.localStorage.getItem(key) || "{}").access_token, SESSION_KEY);
    const me = await page.request.get(`${API_URL}/api/auth/me`, { headers: { Authorization: `Bearer ${token}` } });
    expect((await me.json()).user.email).toBe(email.toLowerCase());
  });
});

test.describe("landing page", () => {
  test("renders every section without errors", async ({ page }) => {
    const errors = trackPageErrors(page);
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Know what a poultry shed will cost");
    for (const id of ["questions", "how-it-works", "bank", "birds", "ai", "faq"]) {
      await expect(page.locator(`#${id}`)).toBeAttached();
    }
    await page.getByRole("link", { name: "FAQ" }).first().click();
    await expect(page).toHaveURL(/#faq$/);
    expect(errors).toEqual([]);
  });

  test("the header Sign Up opens sign-up", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: /Sign Up/i }).first().click();
    await expect(page).toHaveURL(/\/signup$/);
  });

  test("the main button asks for an account, then goes on to the setup questions", async ({ page }) => {
    await page.goto("/");
    // The hero, the closing band and the footer all start the setup questions; the hero one is first.
    await page.getByRole("link", { name: "Plan my farm" }).first().click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(page.getByText("Log in to plan your farm.")).toBeVisible();
    await page.getByRole("link", { name: "Create account" }).click();
    await page.getByLabel("Name").fill("E2E Grower");
    await page.getByLabel("Email").fill(uniqueEmail("plan"));
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/start$/);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  });
});

test("sign-up checks its own fields inline, in the app's words, and focuses the first to fix (audit F15)", async ({ page }) => {
  await page.goto("/signup");
  await page.getByRole("button", { name: "Create account" }).click();
  const name = page.getByLabel("Name");
  await expect(name).toBeFocused();
  await expect(name).toHaveAttribute("aria-invalid", "true");
  await expect(page.getByText("Please fill this in.").first()).toBeVisible();
  await page.getByLabel("Email").fill("farmer@");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText("Enter an email address like name@example.com.")).toBeVisible();
});
