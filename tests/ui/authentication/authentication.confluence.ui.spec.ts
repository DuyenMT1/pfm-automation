import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { AuthenticationPage } from "../../../pages/authentication/authentication.page.js";

const EXISTING_EMAIL = process.env.AUTH_EXISTING_EMAIL;
const EXISTING_PASSWORD = process.env.AUTH_EXISTING_PASSWORD;
const LOCKOUT_EMAIL = process.env.AUTH_LOCKOUT_EMAIL;
const PRELOCKED_EMAIL = process.env.AUTH_PRELOCKED_EMAIL;
const PRELOCKED_PASSWORD = process.env.AUTH_PRELOCKED_PASSWORD;
const RESET_URL_OPEN = process.env.AUTH_RESET_URL_OPEN;
const RESET_URL_POLICY = process.env.AUTH_RESET_URL_POLICY;
const RESET_URL_MISMATCH = process.env.AUTH_RESET_URL_MISMATCH;
const RESET_URL_SUCCESS = process.env.AUTH_RESET_URL_SUCCESS;
const EXPIRED_RESET_URL = process.env.AUTH_EXPIRED_RESET_URL;
const FORGOT_MESSAGE = "Nếu Email đã đăng ký, hướng dẫn đặt lại mật khẩu sẽ được gửi đến Email của bạn.";
const LOCK_MESSAGE = "Tài khoản đã bị tạm khóa. Vui lòng thử lại sau 15 phút.";

function registrationData(overrides: Partial<{ fullName: string; email: string; password: string; confirmPassword: string }> = {}) {
  return {
    fullName: "PFM Automation User",
    email: `ui.${randomUUID()}@example.com`,
    password: "Password1!",
    confirmPassword: "Password1!",
    ...overrides,
  };
}

test.describe("Authentication UI – Confluence UI Testcase Suite (Mobile Web)", () => {
  test.skip(process.env.RUN_AUTH_UI !== "true", "Set RUN_AUTH_UI=true after the Mobile Web environment and selectors are verified.");
  test("AUTH-UI-TC-001 – Registration screen renders", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await expect(page.getByLabel(/họ và tên|full name/i)).toBeVisible();
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel(/^password$|mật khẩu(?!.*xác nhận)/i)).toBeVisible();
    await expect(page.getByLabel(/confirm password|xác nhận.*mật khẩu|xác nhận password/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /tạo tài khoản|đăng ký/i })).toBeVisible();
  });

  test("AUTH-UI-TC-002 – All Registration fields are required", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await auth.submitRegistration();
    await expect(page.getByText("Vui lòng nhập Họ và tên")).toBeVisible();
    await expect(page.getByText("Vui lòng nhập Email")).toBeVisible();
    await expect(page.getByText("Vui lòng nhập Password")).toBeVisible();
    await expect(page.getByText("Vui lòng xác nhận Password")).toBeVisible();
  });

  test("AUTH-UI-TC-003 – Valid Full Name is accepted", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    const data = registrationData();
    await auth.openRegistration();
    await auth.fillRegistration(data);
    await auth.submitRegistration();
    await expect(page).toHaveURL(/login/i);
  });

  test("AUTH-UI-TC-004 – Full Name over 255 characters is rejected", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await auth.fillRegistration(registrationData({ fullName: "A".repeat(256) }));
    await auth.submitRegistration();
    await expect(page.getByText("Họ và tên không được vượt quá 255 ký tự")).toBeVisible();
  });

  test("AUTH-UI-TC-005 – Invalid Email format", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await auth.fillRegistration(registrationData({ email: "abc@" }));
    await auth.submitRegistration();
    await expect(page.getByText("Email không đúng định dạng")).toBeVisible();
  });

  test("AUTH-UI-TC-006 – Email exceeds 254 characters", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    const email = `${"a".repeat(243)}@example.com`;
    await auth.openRegistration();
    await auth.fillRegistration(registrationData({ email }));
    await auth.submitRegistration();
    await expect(page.getByText("Email không được vượt quá 254 ký tự")).toBeVisible();
  });

  test("AUTH-UI-TC-007 – Duplicate Email", async ({ page }) => {
    test.skip(!EXISTING_EMAIL, "Set AUTH_EXISTING_EMAIL to a pre-created synthetic SIT user.");
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await auth.fillRegistration(registrationData({ email: EXISTING_EMAIL! }));
    await auth.submitRegistration();
    await auth.expectToast("Email này đã được đăng ký");
  });

  test("AUTH-UI-TC-008 – Password missing uppercase", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await auth.fillRegistration(registrationData({ password: "password1!", confirmPassword: "password1!" }));
    await auth.submitRegistration();
    await expect(page.getByText("Password chưa đáp ứng yêu cầu")).toBeVisible();
  });

  test("AUTH-UI-TC-009 – Password below 8 characters", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await auth.fillRegistration(registrationData({ password: "Aa1!123", confirmPassword: "Aa1!123" }));
    await auth.submitRegistration();
    await expect(page.getByText("Password chưa đáp ứng yêu cầu")).toBeVisible();
  });

  test("AUTH-UI-TC-010 – Password exceeds 64 characters", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    const password = `Aa1!${"a".repeat(61)}`;
    await auth.openRegistration();
    await auth.fillRegistration(registrationData({ password, confirmPassword: password }));
    await auth.submitRegistration();
    await expect(page.getByText("Password chưa đáp ứng yêu cầu")).toBeVisible();
  });

  test("AUTH-UI-TC-011 – Confirm Password mismatch", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await auth.fillRegistration(registrationData({ confirmPassword: "DifferentPassword1!" }));
    await auth.submitRegistration();
    await expect(page.getByText("Mật khẩu xác nhận không khớp")).toBeVisible();
  });

  test("AUTH-UI-TC-012 – Password show/hide toggle", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    const password = page.getByLabel(/^password$|mật khẩu(?!.*xác nhận)/i);
    await password.fill("Password1!");
    await expect(password).toHaveAttribute("type", "password");
    await page.getByRole("button", { name: /hiển thị password|hiện mật khẩu|show password/i }).click();
    await expect(password).toHaveAttribute("type", "text");
    await page.getByRole("button", { name: /ẩn password|ẩn mật khẩu|hide password/i }).click();
    await expect(password).toHaveAttribute("type", "password");
    await expect(password).toHaveValue("Password1!");
  });

  test("AUTH-UI-TC-013 – Registration does not auto-login", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    const data = registrationData();
    await auth.openRegistration();
    await auth.fillRegistration(data);
    await auth.submitRegistration();
    await expect(page).toHaveURL(/login/i);
    await auth.fillLogin(data.email, data.password);
    await auth.submitLogin();
    await expect(page).toHaveURL(/dashboard/i);
  });

  test("AUTH-UI-TC-014 – Login screen renders", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openLogin();
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByLabel(/^password$|mật khẩu/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /đăng nhập/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /quên mật khẩu/i })).toBeVisible();
    await expect(page.getByRole("link", { name: /đăng ký|tạo tài khoản/i })).toBeVisible();
    await expect(page.getByText(/remember me/i)).toHaveCount(0);
  });

  test("AUTH-UI-TC-015 – Login fields are required", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openLogin();
    await auth.submitLogin();
    await expect(page.getByText("Vui lòng nhập Email")).toBeVisible();
    await expect(page.getByText("Vui lòng nhập Password")).toBeVisible();
  });

  test("AUTH-UI-TC-016 – Login invalid Email format", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openLogin();
    await auth.fillLogin("abc@", "Password1!");
    await auth.submitLogin();
    await expect(page.getByText("Email không đúng định dạng")).toBeVisible();
  });

  test("AUTH-UI-TC-017 – Login with valid credentials", async ({ page }) => {
    test.skip(!EXISTING_EMAIL || !EXISTING_PASSWORD, "Set synthetic SIT credentials.");
    const auth = new AuthenticationPage(page);
    await auth.login(EXISTING_EMAIL!, EXISTING_PASSWORD!);
    await expect(page).toHaveURL(/dashboard/i);
  });

  test("AUTH-UI-TC-018 – Login with unknown Email", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.login(`unknown.${randomUUID()}@example.com`, "Password1!");
    await auth.expectToast("Thông tin đăng nhập chưa chính xác");
  });

  test("AUTH-UI-TC-019 – Login with incorrect Password", async ({ page }) => {
    test.skip(!EXISTING_EMAIL, "Set AUTH_EXISTING_EMAIL.");
    const auth = new AuthenticationPage(page);
    await auth.login(EXISTING_EMAIL!, "WrongPassword1!");
    await auth.expectToast("Thông tin đăng nhập chưa chính xác");
  });

  test("AUTH-UI-TC-020 – Email is trimmed and case-insensitive", async ({ page }) => {
    test.skip(!EXISTING_EMAIL || !EXISTING_PASSWORD, "Set synthetic SIT credentials.");
    const auth = new AuthenticationPage(page);
    await auth.login(` ${EXISTING_EMAIL!.toUpperCase()} `, EXISTING_PASSWORD!);
    await expect(page).toHaveURL(/dashboard/i);
  });

  test("AUTH-UI-TC-021 – Password is not trimmed", async ({ page }) => {
    test.skip(!process.env.AUTH_WHITESPACE_EMAIL || !process.env.AUTH_WHITESPACE_PASSWORD, "Set dedicated whitespace-password SIT credentials.");
    const auth = new AuthenticationPage(page);
    await auth.login(process.env.AUTH_WHITESPACE_EMAIL!, process.env.AUTH_WHITESPACE_PASSWORD!);
    await expect(page).toHaveURL(/dashboard/i);
  });

  test("AUTH-UI-TC-022 – Account locks after five consecutive failures", async ({ page }) => {
    test.skip(!LOCKOUT_EMAIL, "Set AUTH_LOCKOUT_EMAIL to a dedicated resettable SIT account.");
    const auth = new AuthenticationPage(page);
    for (let i = 0; i < 5; i++) {
      await auth.login(LOCKOUT_EMAIL!, "WrongPassword1!");
      if (i < 4) await page.waitForTimeout(250);
    }
    await auth.expectToast(LOCK_MESSAGE);
  });

  test("AUTH-UI-TC-023 – Correct Password is rejected while account is locked", async ({ page }) => {
    test.skip(!PRELOCKED_EMAIL || !PRELOCKED_PASSWORD, "Set credentials for a pre-locked synthetic SIT account.");
    const auth = new AuthenticationPage(page);
    await auth.login(PRELOCKED_EMAIL!, PRELOCKED_PASSWORD!);
    await auth.expectToast(LOCK_MESSAGE);
  });

  test("AUTH-UI-TC-024 – Forgot Password screen renders", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openForgotPassword();
    await expect(page.getByText("Quên mật khẩu")).toBeVisible();
    await expect(page.getByText(/nhập email đã đăng ký/i)).toBeVisible();
    await expect(page.getByLabel(/email/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /gửi yêu cầu/i })).toBeVisible();
  });

  test("AUTH-UI-TC-025 – Forgot Password required and format validation", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openForgotPassword();
    await page.getByRole("button", { name: /gửi yêu cầu/i }).click();
    await expect(page.getByText("Vui lòng nhập Email")).toBeVisible();
    await page.getByLabel(/email/i).fill("abc@");
    await page.getByRole("button", { name: /gửi yêu cầu/i }).click();
    await expect(page.getByText("Email không đúng định dạng")).toBeVisible();
  });

  test("AUTH-UI-TC-026 – Forgot Password response for existing Email", async ({ page }) => {
    test.skip(!EXISTING_EMAIL, "Set AUTH_EXISTING_EMAIL.");
    const auth = new AuthenticationPage(page);
    await auth.openForgotPassword();
    await auth.submitForgotPassword(EXISTING_EMAIL!);
    await auth.expectToast(FORGOT_MESSAGE);
  });

  test("AUTH-UI-TC-027 – Forgot Password response for unknown Email", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openForgotPassword();
    await auth.submitForgotPassword(`unknown.${randomUUID()}@example.com`);
    await auth.expectToast(FORGOT_MESSAGE);
  });

  test("AUTH-UI-TC-028 – Reset Password screen opens from valid link", async ({ page }) => {
    test.skip(!RESET_URL_OPEN, "Set AUTH_RESET_URL_OPEN using the approved test mailbox integration.");
    const auth = new AuthenticationPage(page);
    await auth.openResetPassword(RESET_URL_OPEN);
    await expect(page.getByLabel(/password mới|mật khẩu mới/i)).toBeVisible();
    await expect(page.getByLabel(/confirm password|xác nhận.*(password|mật khẩu)/i)).toBeVisible();
    await expect(page.getByRole("button", { name: /đặt lại mật khẩu/i })).toBeVisible();
  });

  test("AUTH-UI-TC-029 – Reset Password policy validation", async ({ page }) => {
    test.skip(!RESET_URL_POLICY, "Set AUTH_RESET_URL_POLICY using the approved test mailbox integration.");
    const auth = new AuthenticationPage(page);
    await auth.openResetPassword(RESET_URL_POLICY);
    await auth.fillResetPassword("weak", "weak");
    await auth.submitResetPassword();
    await expect(page.getByText("Password chưa đáp ứng yêu cầu")).toBeVisible();
  });

  test("AUTH-UI-TC-030 – Reset Password confirmation mismatch", async ({ page }) => {
    test.skip(!RESET_URL_MISMATCH, "Set AUTH_RESET_URL_MISMATCH using the approved test mailbox integration.");
    const auth = new AuthenticationPage(page);
    await auth.openResetPassword(RESET_URL_MISMATCH);
    await auth.fillResetPassword("NewPassword1!", "DifferentPassword1!");
    await auth.submitResetPassword();
    await expect(page.getByText("Mật khẩu xác nhận không khớp")).toBeVisible();
  });

  test("AUTH-UI-TC-031 – Expired or invalid reset link", async ({ page }) => {
    test.skip(!EXPIRED_RESET_URL, "Set AUTH_EXPIRED_RESET_URL from a controlled SIT fixture.");
    const auth = new AuthenticationPage(page);
    await auth.openResetPassword(EXPIRED_RESET_URL);
    await expect(page.getByText("Liên kết đặt lại mật khẩu đã hết hạn hoặc không hợp lệ. Vui lòng gửi yêu cầu đặt lại mật khẩu mới.")).toBeVisible();
  });

  test("AUTH-UI-TC-032 – Reset Password success", async ({ page }) => {
    test.skip(!RESET_URL_SUCCESS, "Set AUTH_RESET_URL_SUCCESS using the approved test mailbox integration.");
    const auth = new AuthenticationPage(page);
    await auth.openResetPassword(RESET_URL_SUCCESS);
    await auth.fillResetPassword("NewPassword1!", "NewPassword1!");
    await auth.submitResetPassword();
    await auth.expectToast("Mật khẩu đã được đặt lại thành công");
    await expect(page).toHaveURL(/login/i);
  });

  test("AUTH-UI-TC-033 – Profile is read-only and displays current user", async ({ page }) => {
    test.skip(!EXISTING_EMAIL || !EXISTING_PASSWORD || !process.env.AUTH_EXISTING_FULL_NAME, "Set synthetic SIT credentials including AUTH_EXISTING_FULL_NAME.");
    const auth = new AuthenticationPage(page);
    await auth.login(EXISTING_EMAIL!, EXISTING_PASSWORD!);
    await auth.openProfile();
    await expect(page.getByText(EXISTING_EMAIL!, { exact: true })).toBeVisible();
    await expect(page.getByText(process.env.AUTH_EXISTING_FULL_NAME!, { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: /đăng xuất/i })).toBeVisible();
    await expect(page.getByRole("navigation").getByText(/tổng quan|giao dịch|ngân sách|khác/i).first()).toBeVisible();
  });

  test("AUTH-UI-TC-034 – Logout confirmation dialog", async ({ page }) => {
    test.skip(!EXISTING_EMAIL || !EXISTING_PASSWORD, "Set synthetic SIT credentials.");
    const auth = new AuthenticationPage(page);
    await auth.login(EXISTING_EMAIL!, EXISTING_PASSWORD!);
    await auth.openProfile();
    await auth.openLogoutDialog();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("button", { name: /hủy/i })).toBeVisible();
    await expect(page.getByRole("dialog").getByRole("button", { name: /đăng xuất/i })).toBeVisible();
  });

  test("AUTH-UI-TC-035 – Cancel Logout preserves session", async ({ page }) => {
    test.skip(!EXISTING_EMAIL || !EXISTING_PASSWORD, "Set synthetic SIT credentials.");
    const auth = new AuthenticationPage(page);
    await auth.login(EXISTING_EMAIL!, EXISTING_PASSWORD!);
    await auth.openProfile();
    await auth.openLogoutDialog();
    await auth.cancelLogout();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText(EXISTING_EMAIL!, { exact: true })).toBeVisible();
  });

  test("AUTH-UI-TC-036 – Confirm Logout revokes current session", async ({ page }) => {
    test.skip(!EXISTING_EMAIL || !EXISTING_PASSWORD, "Set synthetic SIT credentials.");
    const auth = new AuthenticationPage(page);
    await auth.login(EXISTING_EMAIL!, EXISTING_PASSWORD!);
    await auth.openProfile();
    await auth.openLogoutDialog();
    await auth.confirmLogout();
    await expect(page).toHaveURL(/login/i);
  });
});
