import { test, expect } from "../../../fixtures/ui.fixture.js";
import { loginTestData } from "../../../test-data/auth/ui-login.data.js";

test.describe("User & Authentication - Login", () => {
  test.beforeEach(async ({ loginPage }) => {
    await loginPage.open();
  });

  test("SIT-AUTH-LOGIN-001 - Login with valid credentials", async ({ loginPage, page }) => {
    test.skip(
      !loginTestData.validUser.email || !loginTestData.validUser.password,
      "Set UI_LOGIN_EMAIL and UI_LOGIN_PASSWORD in .env to run this test.",
    );

    await loginPage.login(
      loginTestData.validUser.email,
      loginTestData.validUser.password,
    );

    await expect(page).not.toHaveURL(/\/dang-nhap(?:\?.*)?$/);
  });

  test("SIT-AUTH-LOGIN-002 - Submit with empty Email", async ({ loginPage, page }) => {
    await loginPage.passwordInput.fill(loginTestData.nonEmptyPassword);
    await loginPage.submitButton.click();

    await expect(page.getByText("Vui lòng nhập Email", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/dang-nhap(?:\?.*)?$/);
  });

  test("SIT-AUTH-LOGIN-003 - Submit with empty Password", async ({ loginPage, page }) => {
    await loginPage.emailInput.fill(loginTestData.validFormatEmail);
    await loginPage.submitButton.click();

    await expect(page.getByText("Vui lòng nhập Password", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/dang-nhap(?:\?.*)?$/);
  });

  test("SIT-AUTH-LOGIN-004 - Submit with invalid Email format", async ({ loginPage, page }) => {
    await loginPage.emailInput.fill(loginTestData.invalidFormatEmail);
    await loginPage.passwordInput.fill("AnyPassword1!");
    await loginPage.submitButton.click();

    await expect(page.getByText("Email không đúng định dạng", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/\/dang-nhap(?:\?.*)?$/);
  });

  test("SIT-AUTH-LOGIN-005 - Unknown Email shows generic authentication error", async ({ loginPage, page }) => {
    test.skip(
      !loginTestData.unknownUser.email || !loginTestData.unknownUser.password,
      "Set UI_LOGIN_UNKNOWN_EMAIL and UI_LOGIN_UNKNOWN_PASSWORD in .env to run this test.",
    );

    await loginPage.login(
      loginTestData.unknownUser.email,
      loginTestData.unknownUser.password,
    );

    await expect(
      page.getByText("Thông tin đăng nhập chưa chính xác", { exact: true }),
    ).toBeVisible();
    await expect(page).toHaveURL(/\/dang-nhap(?:\?.*)?$/);
  });

  test("SIT-AUTH-LOGIN-010 - Navigate to Forgot Password", async ({ loginPage, page }) => {
    await loginPage.forgotPasswordLink.click();
    await expect(page).toHaveURL(/\/quen-mat-khau$/);
  });

  test("SIT-AUTH-LOGIN-011 - Navigate to Registration", async ({ loginPage, page }) => {
    await loginPage.registrationLink.click();
    await expect(page).toHaveURL(/\/dang-ky$/);
  });
});
