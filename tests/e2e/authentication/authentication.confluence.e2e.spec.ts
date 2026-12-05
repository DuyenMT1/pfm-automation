import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { AuthenticationApi } from "../../../api-clients/authentication/authentication.api.js";
import { AuthenticationPage } from "../../../pages/authentication/authentication.page.js";

const email = process.env.AUTH_EXISTING_EMAIL;
const password = process.env.AUTH_EXISTING_PASSWORD;
const loginConfirmed = process.env.AUTH_LOGIN_ENDPOINT_CONFIRMED === "true";
const logoutConfirmed = process.env.AUTH_LOGOUT_ENDPOINT_CONFIRMED === "true";
const protectedPath = process.env.AUTH_PROTECTED_ENDPOINT;
const resetToken = process.env.AUTH_RESET_E2E_TOKEN;
const expiredResetUrl = process.env.AUTH_EXPIRED_RESET_URL;
const resetUrl = process.env.AUTH_RESET_E2E_URL;
const PASSWORD = "Password1!";
const NEW_PASSWORD = "NewPassword1!";

function registrationData() {
  return {
    fullName: "PFM E2E Automation User",
    email: `e2e.${randomUUID()}@example.com`,
    password: PASSWORD,
    confirmPassword: PASSWORD,
  };
}

test.describe("Authentication E2E – Confluence E2E Testcase Suite", () => {
  test.skip(process.env.RUN_AUTH_E2E !== "true", "Set RUN_AUTH_E2E=true after all dependent services are ready.");
  test("AUTH-E2E-TC-001 – Registration then Login happy path", async ({ page }) => {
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

  test("AUTH-E2E-TC-002 – Duplicate registration is prevented", async ({ page, request }) => {
    const api = new AuthenticationApi(request);
    const auth = new AuthenticationPage(page);
    const data = registrationData();
    expect((await api.register(data)).status()).toBe(201);
    await auth.openRegistration();
    await auth.fillRegistration(data);
    await auth.submitRegistration();
    await auth.expectToast("Email này đã được đăng ký");
  });

  test("AUTH-E2E-TC-003 – Login, Profile, cancel Logout, then confirm Logout", async ({ page }) => {
    test.skip(!email || !password, "Set synthetic SIT credentials.");
    const auth = new AuthenticationPage(page);
    await auth.login(email!, password!);
    await expect(page).toHaveURL(/dashboard/i);
    await auth.openProfile();
    await expect(page.getByText(email!, { exact: true })).toBeVisible();
    await auth.openLogoutDialog();
    await auth.cancelLogout();
    await expect(page.getByText(email!, { exact: true })).toBeVisible();
    await auth.openLogoutDialog();
    await auth.confirmLogout();
    await expect(page).toHaveURL(/login/i);
  });

  test("AUTH-E2E-TC-004 – Protected access is denied after Logout", async ({ page, request }) => {
    test.skip(!email || !password || !protectedPath, "Set synthetic credentials and AUTH_PROTECTED_ENDPOINT.");
    test.skip(!loginConfirmed || !logoutConfirmed, "Login/Logout endpoints require confirmation.");
    const api = new AuthenticationApi(request);
    const auth = new AuthenticationPage(page);
    const login = await api.login({ email: process.env.AUTH_SESSION_RESET_EMAIL!, password: process.env.AUTH_SESSION_RESET_PASSWORD! });
    expect(login.status()).toBe(200);
    const token = (await login.json()).accessToken as string;
    await auth.login(email!, password!);
    expect((await api.logout(token)).status()).toBe(204);
    const protectedResponse = await request.get(`${process.env.API_BASE_URL ?? "http://localhost:3000"}${protectedPath}`, { headers: { Authorization: `Bearer ${token}` } });
    expect(protectedResponse.status()).toBe(401);
    await page.reload();
    await expect(page).toHaveURL(/login|dashboard/i);
  });

  test("AUTH-E2E-TC-005 – Forgot, Reset, then Login with new Password", async ({ page }) => {
    test.skip(!process.env.AUTH_RESET_E2E_EMAIL || !resetUrl, "Requires AUTH_RESET_E2E_EMAIL and approved mailbox integration.");
    const auth = new AuthenticationPage(page);
    await auth.openForgotPassword();
    await auth.submitForgotPassword(process.env.AUTH_RESET_E2E_EMAIL!);
    await auth.expectToast("Nếu Email đã đăng ký, hướng dẫn đặt lại mật khẩu sẽ được gửi đến Email của bạn.");
    await auth.openResetPassword(resetUrl);
    await auth.fillResetPassword(NEW_PASSWORD, NEW_PASSWORD);
    await auth.submitResetPassword();
    await auth.expectToast("Mật khẩu đã được đặt lại thành công");
    await expect(page).toHaveURL(/login/i);
    await auth.fillLogin(email!, NEW_PASSWORD);
    await auth.submitLogin();
    await expect(page).toHaveURL(/dashboard/i);
  });

  test("AUTH-E2E-TC-006 – Forgot Password does not disclose account existence", async ({ request }) => {
    test.skip(!email, "Set AUTH_EXISTING_EMAIL to a synthetic SIT account.");
    const api = new AuthenticationApi(request);
    const existing = await api.requestPasswordReset(email!);
    const unknown = await api.requestPasswordReset(`unknown.${randomUUID()}@example.com`);
    expect(existing.status()).toBe(202);
    expect(unknown.status()).toBe(202);
    expect(await existing.json()).toEqual(await unknown.json());
  });

  test("AUTH-E2E-TC-007 – Expired reset link cannot change Password", async ({ page }) => {
    test.skip(!expiredResetUrl, "Set AUTH_EXPIRED_RESET_URL from a controlled SIT fixture.");
    const auth = new AuthenticationPage(page);
    await auth.openResetPassword(expiredResetUrl);
    await expect(page.getByText("Liên kết đặt lại mật khẩu đã hết hạn hoặc không hợp lệ. Vui lòng gửi yêu cầu đặt lại mật khẩu mới.")).toBeVisible();
  });

  test("AUTH-E2E-TC-008 – Account lock after five failed Login attempts", async ({ page }) => {
    test.skip(!process.env.AUTH_LOCKOUT_EMAIL || !process.env.AUTH_LOCKOUT_PASSWORD, "Set a dedicated resettable lockout SIT user.");
    const auth = new AuthenticationPage(page);
    const lockedEmail = process.env.AUTH_LOCKOUT_EMAIL!;
    for (let attempt = 0; attempt < 5; attempt++) {
      await auth.login(lockedEmail, "WrongPassword1!");
    }
    await auth.login(lockedEmail, process.env.AUTH_LOCKOUT_PASSWORD!);
    await auth.expectToast("Tài khoản đã bị tạm khóa. Vui lòng thử lại sau 15 phút.");
  });

  test("AUTH-E2E-TC-009 – Session lifetime does not exceed 24 hours", async ({ request }) => {
    test.skip(!email || !password, "Set synthetic SIT credentials.");
    test.skip(!loginConfirmed, "Login endpoint is marked proposed in API Contract v16.");
    const api = new AuthenticationApi(request);
    const response = await api.login({ email: email!, password: password! });
    expect(response.status()).toBe(200);
    const body = await response.json();
    const expiresAt = Date.parse(body.sessionExpiresAt);
    expect(Number.isFinite(expiresAt)).toBe(true);
    expect(expiresAt - Date.now()).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
  });

  test("AUTH-E2E-TC-010 – Reset Password invalidates all active sessions", async ({ request }) => {
    test.skip(!process.env.AUTH_SESSION_RESET_EMAIL || !process.env.AUTH_SESSION_RESET_PASSWORD || !process.env.AUTH_SESSION_RESET_TOKEN || !protectedPath, "Requires dedicated session-invalidation SIT credentials, token and protected endpoint.");
    test.skip(!loginConfirmed, "Login endpoint is marked proposed in API Contract v16.");
    const api = new AuthenticationApi(request);
    const first = await api.login({ email: email!, password: password! });
    const second = await api.login({ email: email!, password: password! });
    expect(first.status()).toBe(200);
    expect(second.status()).toBe(200);
    const tokenA = (await first.json()).accessToken as string;
    const tokenB = (await second.json()).accessToken as string;
    const reset = await api.resetPassword({ token: process.env.AUTH_SESSION_RESET_TOKEN!, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });
    expect(reset.status()).toBe(200);
    const base = (process.env.API_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
    for (const token of [tokenA, tokenB]) {
      const response = await request.get(`${base}${protectedPath}`, { headers: { Authorization: `Bearer ${token}` } });
      expect(response.status()).toBe(401);
    }
  });

  test("AUTH-E2E-TC-011 – Logout revokes current session only", async ({ request }) => {
    test.skip(!email || !password || !protectedPath, "Requires synthetic user and confirmed protected endpoint.");
    test.skip(!loginConfirmed || !logoutConfirmed, "Login/Logout endpoints are marked proposed in API Contract v16.");
    const api = new AuthenticationApi(request);
    const first = await api.login({ email: email!, password: password! });
    const second = await api.login({ email: email!, password: password! });
    const tokenA = (await first.json()).accessToken as string;
    const tokenB = (await second.json()).accessToken as string;
    expect((await api.logout(tokenA)).status()).toBe(204);
    const base = (process.env.API_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");
    const [responseA, responseB] = await Promise.all([
      request.get(`${base}${protectedPath}`, { headers: { Authorization: `Bearer ${tokenA}` } }),
      request.get(`${base}${protectedPath}`, { headers: { Authorization: `Bearer ${tokenB}` } }),
    ]);
    expect(responseA.status()).toBe(401);
    expect(responseB.ok()).toBe(true);
  });
});
