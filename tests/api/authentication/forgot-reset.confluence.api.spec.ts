import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { AuthenticationApi } from "../../../api-clients/authentication/authentication.api.js";

const existingEmail = process.env.AUTH_EXISTING_EMAIL;
const resetToken = process.env.AUTH_RESET_TOKEN;
const expiredToken = process.env.AUTH_EXPIRED_RESET_TOKEN;
const NEW_PASSWORD = "NewPassword1!";

async function expectError(response: { status(): number; json(): Promise<any> }, status: number, code?: string) {
  expect(response.status()).toBe(status);
  if (code) expect((await response.json()).errorCode).toBe(code);
}

test.describe("Authentication API – Forgot and Reset Password (Confluence AUTH-API-TC-030..040)", () => {
  test.skip(process.env.RUN_AUTH_API !== "true", "Set RUN_AUTH_API=true after the API environment is ready.");
  test("AUTH-API-TC-030 – Forgot Password for existing Email", async ({ request }) => {
    test.skip(!existingEmail, "Set AUTH_EXISTING_EMAIL to a synthetic SIT account.");
    const api = new AuthenticationApi(request);
    const response = await api.requestPasswordReset(existingEmail!);
    expect(response.status()).toBe(202);
    expect((await response.json()).message).toBe("Nếu Email đã đăng ký, hướng dẫn đặt lại mật khẩu sẽ được gửi đến Email của bạn.");
  });

  test("AUTH-API-TC-031 – Forgot Password for unknown Email", async ({ request }) => {
    const api = new AuthenticationApi(request);
    const response = await api.requestPasswordReset(`unknown.${randomUUID()}@example.com`);
    expect(response.status()).toBe(202);
    expect((await response.json()).message).toBe("Nếu Email đã đăng ký, hướng dẫn đặt lại mật khẩu sẽ được gửi đến Email của bạn.");
  });

  test("AUTH-API-TC-032 – Forgot Password with missing or invalid Email", async ({ request }) => {
    const api = new AuthenticationApi(request);
    const missing = await request.post(`${api.baseUrl}/auth/password-reset-requests`, { data: {} });
    const invalid = await api.requestPasswordReset("abc@");
    await expectError(missing, 400);
    await expectError(invalid, 400);
  });

  test("AUTH-API-TC-033 – Forgot Password Email normalization", async ({ request }) => {
    test.skip(!existingEmail, "Set AUTH_EXISTING_EMAIL to a synthetic SIT account.");
    const api = new AuthenticationApi(request);
    const response = await api.requestPasswordReset(` ${existingEmail!.toUpperCase()} `);
    expect(response.status()).toBe(202);
  });

  test("AUTH-API-TC-034 – Reset Password with valid token", async ({ request }) => {
    test.skip(!resetToken, "Set AUTH_RESET_TOKEN through an approved test mailbox/token fixture.");
    const api = new AuthenticationApi(request);
    const response = await api.resetPassword({ token: resetToken!, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });
    expect(response.status()).toBe(200);
    expect((await response.json()).message).toBe("Mật khẩu đã được đặt lại thành công");
  });

  test("AUTH-API-TC-035 – Reset Password with expired token", async ({ request }) => {
    test.skip(!expiredToken, "Set AUTH_EXPIRED_RESET_TOKEN from a controlled SIT fixture.");
    const api = new AuthenticationApi(request);
    await expectError(await api.resetPassword({ token: expiredToken!, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }), 400, "PASSWORD_RESET_LINK_INVALID");
  });

  test("AUTH-API-TC-036 – Reset Password with invalid token", async ({ request }) => {
    const api = new AuthenticationApi(request);
    await expectError(await api.resetPassword({ token: `invalid-${randomUUID()}`, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD }), 400, "PASSWORD_RESET_LINK_INVALID");
  });

  test("AUTH-API-TC-037 – Reset Password without token", async ({ request }) => {
    const api = new AuthenticationApi(request);
    const response = await request.post(`${api.baseUrl}/auth/password-resets`, { data: { newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD } });
    await expectError(response, 400);
  });

  test("AUTH-API-TC-038 – Reset Password with weak Password", async ({ request }) => {
    test.skip(!resetToken, "A valid reset token is required to reach password policy validation.");
    const api = new AuthenticationApi(request);
    await expectError(await api.resetPassword({ token: resetToken!, newPassword: "weak", confirmPassword: "weak" }), 400, "VALIDATION_FAILED");
  });

  test("AUTH-API-TC-039 – Reset Password confirmation mismatch", async ({ request }) => {
    test.skip(!resetToken, "A valid reset token is required to reach confirmation validation.");
    const api = new AuthenticationApi(request);
    await expectError(await api.resetPassword({ token: resetToken!, newPassword: NEW_PASSWORD, confirmPassword: "DifferentPassword1!" }), 400, "PASSWORD_CONFIRMATION_MISMATCH");
  });

  test("AUTH-API-TC-040 – Reset token cannot be reused", async ({ request }) => {
    test.skip(!resetToken, "Use a disposable SIT user and a fresh reset token from the approved mailbox integration.");
    const api = new AuthenticationApi(request);
    const first = await api.resetPassword({ token: resetToken!, newPassword: NEW_PASSWORD, confirmPassword: NEW_PASSWORD });
    expect(first.status()).toBe(200);
    await expectError(await api.resetPassword({ token: resetToken!, newPassword: "AnotherPassword1!", confirmPassword: "AnotherPassword1!" }), 400, "PASSWORD_RESET_LINK_INVALID");
  });
});
