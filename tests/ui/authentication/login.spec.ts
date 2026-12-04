import { test, expect } from "../../../fixtures/ui.fixture.js";

test.describe("User & Authentication - Login UI", () => {
  test.beforeEach(async ({ loginPage }) => {
    await loginPage.open();
  });

  // UI-AUTH-LOGIN-001
  test("UI-AUTH-LOGIN-001 - Login page displays expected controls", async ({ loginPage }) => {
    await expect(loginPage.heading).toBeVisible();
    await expect(loginPage.emailInput).toBeVisible();
    await expect(loginPage.passwordInput).toBeVisible();
    await expect(loginPage.submitButton).toBeVisible();
    await expect(loginPage.forgotPasswordLink).toBeVisible();
    await expect(loginPage.registrationLink).toBeVisible();
  });

  // UI-AUTH-LOGIN-002
  test("UI-AUTH-LOGIN-002 - Email input uses email type and expected maximum length", async ({ loginPage }) => {
    await expect(loginPage.emailInput).toHaveAttribute("type", "email");
    await expect(loginPage.emailInput).toHaveAttribute("maxlength", "254");
  });

  // UI-AUTH-LOGIN-003
  test("UI-AUTH-LOGIN-003 - Password is masked by default", async ({ loginPage }) => {
    await expect(loginPage.passwordInput).toHaveAttribute("type", "password");
    await expect(loginPage.passwordInput).toHaveAttribute("maxlength", "64");
  });

  // UI-AUTH-LOGIN-004
  test("UI-AUTH-LOGIN-004 - User can toggle password visibility", async ({ loginPage }) => {
    await loginPage.togglePasswordVisibility();
    await expect(loginPage.passwordInput).toHaveAttribute("type", "text");

    await loginPage.togglePasswordVisibility();
    await expect(loginPage.passwordInput).toHaveAttribute("type", "password");
  });

  // SIT-AUTH-LOGIN-010
  test("SIT-AUTH-LOGIN-010 - Navigate to Forgot Password", async ({ loginPage, page }) => {
    await loginPage.forgotPasswordLink.click();
    await expect(page).toHaveURL(/\/quen-mat-khau$/);
  });

  // SIT-AUTH-LOGIN-011
  test("SIT-AUTH-LOGIN-011 - Navigate to Registration", async ({ loginPage, page, registrationPage }) => {
    await loginPage.registrationLink.click();
    await expect(page).toHaveURL(/\/dang-ky$/);
    await expect(registrationPage.heading).toBeVisible();
  });
});
