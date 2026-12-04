import { test, expect } from "../../../fixtures/ui.fixture.js";

test.describe("User & Authentication - Registration UI", () => {
  test.beforeEach(async ({ registrationPage }) => {
    await registrationPage.open();
  });

  // UI-AUTH-REG-001
  test("UI-AUTH-REG-001 - Registration page displays all expected controls", async ({ registrationPage }) => {
    await expect(registrationPage.heading).toBeVisible();
    await expect(registrationPage.fullNameInput).toBeVisible();
    await expect(registrationPage.emailInput).toBeVisible();
    await expect(registrationPage.passwordInput).toBeVisible();
    await expect(registrationPage.confirmPasswordInput).toBeVisible();
    await expect(registrationPage.submitButton).toBeVisible();
    await expect(registrationPage.loginLink).toBeVisible();
  });

  // UI-AUTH-REG-002
  test("UI-AUTH-REG-002 - Full Name input has the specified maximum length", async ({ registrationPage }) => {
    await expect(registrationPage.fullNameInput).toHaveAttribute("maxlength", "255");
  });

  // UI-AUTH-REG-003
  test("UI-AUTH-REG-003 - Email input uses email type and specified maximum length", async ({ registrationPage }) => {
    await expect(registrationPage.emailInput).toHaveAttribute("type", "email");
    await expect(registrationPage.emailInput).toHaveAttribute("maxlength", "254");
  });

  // UI-AUTH-REG-004
  test("UI-AUTH-REG-004 - Password fields are masked by default", async ({ registrationPage }) => {
    await expect(registrationPage.passwordInput).toHaveAttribute("type", "password");
    await expect(registrationPage.passwordInput).toHaveAttribute("maxlength", "64");
    await expect(registrationPage.confirmPasswordInput).toHaveAttribute("type", "password");
  });

  // UI-AUTH-REG-005
  test("UI-AUTH-REG-005 - User can toggle Password visibility", async ({ registrationPage }) => {
    await registrationPage.togglePasswordVisibility("password");
    await expect(registrationPage.passwordInput).toHaveAttribute("type", "text");

    await registrationPage.togglePasswordVisibility("password");
    await expect(registrationPage.passwordInput).toHaveAttribute("type", "password");
  });

  // UI-AUTH-REG-006
  test("UI-AUTH-REG-006 - User can toggle Confirm Password visibility", async ({ registrationPage }) => {
    await registrationPage.togglePasswordVisibility("confirmPassword");
    await expect(registrationPage.confirmPasswordInput).toHaveAttribute("type", "text");

    await registrationPage.togglePasswordVisibility("confirmPassword");
    await expect(registrationPage.confirmPasswordInput).toHaveAttribute("type", "password");
  });

  // SIT-AUTH-REG-001
  test("SIT-AUTH-REG-001 - Existing user can navigate back to Login", async ({ registrationPage, loginPage, page }) => {
    await registrationPage.loginLink.click();
    await expect(page).toHaveURL(/\/dang-nhap$/);
    await expect(loginPage.heading).toBeVisible();
  });
});
