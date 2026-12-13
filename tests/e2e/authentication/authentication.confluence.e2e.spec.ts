import { randomUUID } from "node:crypto";
import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { AuthenticationApi } from "../../../api-clients/authentication/authentication.api.js";
import { AuthenticationPage } from "../../../pages/authentication/authentication.page.js";

const loginConfirmed = process.env.AUTH_LOGIN_ENDPOINT_CONFIRMED === "true";
const logoutConfirmed = process.env.AUTH_LOGOUT_ENDPOINT_CONFIRMED === "true";
const RESET_PATH = process.env.AUTH_RESET_PATH ?? "/dat-lai-mat-khau";
const PASSWORD = "Password1!";
const NEW_PASSWORD = "NewPassword1!";
const LOCK_MESSAGE = "Tài khoản đã bị tạm khóa. Vui lòng thử lại sau 15 phút.";

function registrationData() {
  return {
    fullName: "PFM E2E Automation User",
    email: `e2e.${randomUUID()}@example.com`,
    password: PASSWORD,
    confirmPassword: PASSWORD,
  };
}

type User = ReturnType<typeof registrationData>;

/** Create a fresh synthetic user through the API so every test owns its account. */
async function registerUser(request: APIRequestContext): Promise<User> {
  const user = registrationData();
  const response = await new AuthenticationApi(request).register(user);
  expect(response.status(), `precondition: register synthetic user\n${await response.text()}`).toBe(201);
  return user;
}

async function apiLogin(api: AuthenticationApi, user: User): Promise<string> {
  const response = await api.login({ email: user.email, password: user.password });
  expect(response.status(), "precondition: API login").toBe(200);
  return (await response.json()).accessToken as string;
}

/** Log in through the UI and return the access token the app received. */
async function uiLogin(page: Page, user: User): Promise<string> {
  const auth = new AuthenticationPage(page);
  const session = page.waitForResponse(
    (r) => r.request().method() === "POST" && /\/auth\/sessions$/.test(new URL(r.url()).pathname),
  );
  await auth.login(user.email, user.password);
  const response = await session;
  expect(response.status(), "precondition: UI login").toBe(200);
  await auth.expectDashboard();
  return (await response.json()).accessToken as string;
}

test.describe("Authentication E2E – Confluence E2E Testcase Suite", () => {
  test.skip(process.env.RUN_AUTH_E2E !== "true", "Set RUN_AUTH_E2E=true after all dependent services are ready.");

  test("AUTH-E2E-TC-001 – Registration then Login happy path", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    const data = registrationData();
    await auth.openRegistration();
    await auth.fillRegistration(data);
    await auth.submitRegistration();
    await auth.expectLoginScreen();
    await auth.fillLogin(data.email, data.password);
    await auth.submitLogin();
    await auth.expectDashboard();
  });

  test("AUTH-E2E-TC-002 – Duplicate registration is prevented", async ({ page, request }) => {
    const auth = new AuthenticationPage(page);
    const user = await registerUser(request);
    await auth.openRegistration();
    await auth.fillRegistration(user);
    await auth.submitRegistration();
    await auth.expectToast("Email này đã được đăng ký");
  });

  test("AUTH-E2E-TC-003 – Login, Profile, cancel Logout, then confirm Logout", async ({ page, request }) => {
    const user = await registerUser(request);
    const auth = new AuthenticationPage(page);
    await uiLogin(page, user);
    await auth.openProfile();
    await expect(page.getByText(user.email, { exact: true })).toBeVisible();
    await auth.openLogoutDialog();
    await auth.cancelLogout();
    await expect(page.getByText(user.email, { exact: true })).toBeVisible();
    await auth.openLogoutDialog();
    await auth.confirmLogout();
    await auth.expectLoginScreen();
  });

  test("AUTH-E2E-TC-004 – Protected access is denied after Logout", async ({ page, request }) => {
    test.skip(!loginConfirmed || !logoutConfirmed, "Set AUTH_LOGIN_ENDPOINT_CONFIRMED and AUTH_LOGOUT_ENDPOINT_CONFIRMED to true once the endpoints are confirmed.");
    const api = new AuthenticationApi(request);
    const user = await registerUser(request);
    const token = await uiLogin(page, user);
    const before = await api.getProtected(token);
    expect(before.status(), `protected API before Logout\n${await before.text()}`).toBe(200);

    expect((await api.logout(token)).status()).toBe(204);
    const after = await api.getProtected(token);
    expect(after.status(), `protected API after Logout\n${await after.text()}`).toBe(401);

    // The app's own session was revoked: reloading must not keep the user on a protected screen.
    await page.reload();
    await new AuthenticationPage(page).expectLoginScreen();
  });

  test("AUTH-E2E-TC-005 – Forgot, Reset, then Login with new Password", async ({ page }) => {
    // Needs a real reset link from the user's mailbox: AUTH-OPEN-004 (KAN-112, approved test mailbox).
    const resetEmail = process.env.AUTH_RESET_E2E_EMAIL;
    const resetUrl = process.env.AUTH_RESET_E2E_URL;
    test.skip(!resetEmail || !resetUrl, "Set AUTH_RESET_E2E_EMAIL and AUTH_RESET_E2E_URL from the approved test mailbox (AUTH-OPEN-004).");
    const auth = new AuthenticationPage(page);
    await auth.openForgotPassword();
    await auth.submitForgotPassword(resetEmail!);
    await auth.expectToast("Nếu Email đã đăng ký, hướng dẫn đặt lại mật khẩu sẽ được gửi đến Email của bạn.");
    await auth.openResetPassword(resetUrl);
    await auth.fillResetPassword(NEW_PASSWORD, NEW_PASSWORD);
    await auth.submitResetPassword();
    await auth.expectToast("Mật khẩu đã được đặt lại thành công");
    await auth.expectLoginScreen();
    await auth.fillLogin(resetEmail!, NEW_PASSWORD);
    await auth.submitLogin();
    await auth.expectDashboard();
  });

  test("AUTH-E2E-TC-006 – Forgot Password does not disclose account existence", async ({ request }) => {
    const api = new AuthenticationApi(request);
    const user = await registerUser(request);
    const existing = await api.requestPasswordReset(user.email);
    const unknown = await api.requestPasswordReset(`unknown.${randomUUID()}@example.com`);
    expect(existing.status()).toBe(202);
    expect(unknown.status()).toBe(202);
    expect(await existing.json()).toEqual(await unknown.json());
  });

  test("AUTH-E2E-TC-007 – Expired reset link cannot change Password", async ({ page }) => {
    // Uses AUTH_EXPIRED_RESET_URL when provided, otherwise a link with a random (invalid) token.
    const link = process.env.AUTH_EXPIRED_RESET_URL ?? `${RESET_PATH}?token=e2e-${randomUUID()}`;
    const auth = new AuthenticationPage(page);
    await auth.openResetPassword(link);
    // The app validates the link when the form is submitted.
    await auth.fillResetPassword(NEW_PASSWORD, NEW_PASSWORD);
    await auth.submitResetPassword();
    await expect(page.getByText("Liên kết đặt lại mật khẩu đã hết hạn hoặc không hợp lệ. Vui lòng gửi yêu cầu đặt lại mật khẩu mới.")).toBeVisible();
  });

  test("AUTH-E2E-TC-008 – Account lock after five failed Login attempts", async ({ page, request }) => {
    test.setTimeout(90_000);
    const user = await registerUser(request);
    const auth = new AuthenticationPage(page);
    for (let attempt = 0; attempt < 5; attempt++) {
      await auth.login(user.email, "WrongPassword1!");
      await auth.expectToast(/thông tin đăng nhập chưa chính xác|tài khoản đã bị tạm khóa/i);
    }
    await auth.login(user.email, user.password);
    await auth.expectToast(LOCK_MESSAGE);
  });

  test("AUTH-E2E-TC-009 – Session lifetime does not exceed 24 hours", async ({ request }) => {
    test.skip(!loginConfirmed, "Set AUTH_LOGIN_ENDPOINT_CONFIRMED=true once the Login endpoint is confirmed.");
    const api = new AuthenticationApi(request);
    const user = await registerUser(request);
    const response = await api.login({ email: user.email, password: user.password });
    expect(response.status()).toBe(200);
    const body = await response.json();
    const expiresAt = Date.parse(body.sessionExpiresAt);
    expect(Number.isFinite(expiresAt)).toBe(true);
    expect(expiresAt - Date.now()).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
  });

  test("AUTH-E2E-TC-010 – Reset Password invalidates all active sessions", async ({ request }) => {
    // Needs a real reset token for the same user: AUTH-OPEN-004 (KAN-112, approved test mailbox).
    const email = process.env.AUTH_SESSION_RESET_EMAIL;
    const password = process.env.AUTH_SESSION_RESET_PASSWORD;
    const resetToken = process.env.AUTH_SESSION_RESET_TOKEN;
    test.skip(!email || !password || !resetToken, "Set AUTH_SESSION_RESET_EMAIL/PASSWORD/TOKEN from the approved test mailbox (AUTH-OPEN-004).");
    test.skip(!loginConfirmed, "Set AUTH_LOGIN_ENDPOINT_CONFIRMED=true once the Login endpoint is confirmed.");
    const api = new AuthenticationApi(request);
    const user = { ...registrationData(), email: email!, password: password! };
    const tokenA = await apiLogin(api, user);
    const tokenB = await apiLogin(api, user);
    const reset = await api.resetPassword({ token: resetToken!, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });
    expect(reset.status()).toBe(200);
    for (const token of [tokenA, tokenB]) {
      expect((await api.getProtected(token)).status()).toBe(401);
    }
  });

  test("AUTH-E2E-TC-011 – Logout revokes current session only", async ({ request }) => {
    test.skip(!loginConfirmed || !logoutConfirmed, "Set AUTH_LOGIN_ENDPOINT_CONFIRMED and AUTH_LOGOUT_ENDPOINT_CONFIRMED to true once the endpoints are confirmed.");
    const api = new AuthenticationApi(request);
    const user = await registerUser(request);
    const tokenA = await apiLogin(api, user);
    const tokenB = await apiLogin(api, user);
    expect((await api.logout(tokenA)).status()).toBe(204);
    const [responseA, responseB] = await Promise.all([api.getProtected(tokenA), api.getProtected(tokenB)]);
    expect(responseA.status(), `logged-out session A\n${await responseA.text()}`).toBe(401);
    expect(responseB.status(), `other session B\n${await responseB.text()}`).toBe(200);
  });

  // ---- Added in Confluence v0.2 (gap analysis against URD-PFM-001 v14 / API Contract v16) ----

  test("AUTH-E2E-TC-012 – Email normalization is consistent across Registration, Login and API", async ({ page, request }) => {
    const auth = new AuthenticationPage(page);
    const data = registrationData();
    const typedEmail = `  ${data.email.toUpperCase()}  `;
    await auth.openRegistration();
    await auth.fillRegistration({ ...data, email: typedEmail });
    await auth.submitRegistration();
    await auth.expectLoginScreen();
    await auth.fillLogin(data.email, data.password);
    await auth.submitLogin();
    await auth.expectDashboard();
    const duplicate = await new AuthenticationApi(request).register(data);
    expect(duplicate.status()).toBe(409);
    expect((await duplicate.json()).errorCode).toBe("EMAIL_ALREADY_REGISTERED");
  });

  test("AUTH-E2E-TC-013 – Successful Login resets the failed-attempt counter", async ({ page, request }) => {
    test.setTimeout(120_000);
    const user = await registerUser(request);
    const auth = new AuthenticationPage(page);
    for (let attempt = 0; attempt < 4; attempt++) {
      await auth.login(user.email, "WrongPassword1!");
      await auth.expectToast("Thông tin đăng nhập chưa chính xác.");
    }
    await uiLogin(page, user);
    await page.context().clearCookies();
    await page.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
    // One more failure after a success must not lock the account.
    await auth.login(user.email, "WrongPassword1!");
    await auth.expectToast("Thông tin đăng nhập chưa chính xác.");
    await uiLogin(page, user);
  });

  test("AUTH-E2E-TC-014 – Account lock is isolated per account", async ({ page, request }) => {
    test.setTimeout(120_000);
    const locked = await registerUser(request);
    const other = await registerUser(request);
    const auth = new AuthenticationPage(page);
    for (let attempt = 0; attempt < 5; attempt++) {
      await auth.login(locked.email, "WrongPassword1!");
      await auth.expectToast(/thông tin đăng nhập chưa chính xác|tài khoản đã bị tạm khóa/i);
    }
    await auth.login(locked.email, locked.password);
    await auth.expectToast(LOCK_MESSAGE);
    await uiLogin(page, other);
  });

  test("AUTH-E2E-TC-015 – Session survives reload and is gone after Logout", async ({ page, request }) => {
    const user = await registerUser(request);
    const auth = new AuthenticationPage(page);
    await uiLogin(page, user);
    await page.reload();
    await auth.expectDashboard();
    await auth.openProfile();
    await auth.openLogoutDialog();
    await auth.confirmLogout();
    await auth.expectLoginScreen();
    await page.goto("/");
    await auth.expectLoginScreen();
  });
});
