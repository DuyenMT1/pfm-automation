import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { AuthenticationApi } from "../../../api-clients/authentication/authentication.api.js";
import { environment } from "../../../config/env.js";

const loginConfirmed = process.env.AUTH_LOGIN_ENDPOINT_CONFIRMED === "true";
const logoutConfirmed = process.env.AUTH_LOGOUT_ENDPOINT_CONFIRMED === "true";
const email = process.env.AUTH_EXISTING_EMAIL;
const password = process.env.AUTH_EXISTING_PASSWORD;
const lockoutEmail = process.env.AUTH_LOCKOUT_EMAIL;
const prelockedEmail = process.env.AUTH_PRELOCKED_EMAIL;
const prelockedPassword = process.env.AUTH_PRELOCKED_PASSWORD;

async function expectError(response: { status(): number; json(): Promise<any> }, status: number, code?: string) {
  expect(response.status()).toBe(status);
  if (code) expect((await response.json()).errorCode).toBe(code);
}

test.describe("Authentication API – Login and Logout (Confluence AUTH-API-TC-017..029)", () => {
  test.skip(process.env.RUN_AUTH_API !== "true", "Set RUN_AUTH_API=true after the API environment is ready.");
  test("AUTH-API-TC-017 – Login with valid credentials", async ({ request }) => {
    test.skip(!email || !password, "Set AUTH_EXISTING_EMAIL and AUTH_EXISTING_PASSWORD for a synthetic SIT account.");
    test.skip(!loginConfirmed, "Login endpoint is marked proposed in API Contract v16; set AUTH_LOGIN_ENDPOINT_CONFIRMED=true only after confirmation.");
    const api = new AuthenticationApi(request);
    const response = await api.login({ email: email!, password: password! });
    expect(response.status()).toBe(200);
    const body = await response.json();
    expect(body.accessToken).toBeTruthy();
    expect(body.tokenType).toBe("Bearer");
    const expiresAt = Date.parse(body.sessionExpiresAt);
    expect(Number.isFinite(expiresAt)).toBe(true);
    expect(expiresAt - Date.now()).toBeLessThanOrEqual(24 * 60 * 60 * 1000);
  });

  test("AUTH-API-TC-018 – Login without Email", async ({ request }) => {
    test.skip(!loginConfirmed, "Login endpoint requires confirmation.");
    const api = new AuthenticationApi(request);
    await expectError(await request.post(`${api.baseUrl}/auth/sessions`, { data: { password: "Password1!" } }), 400, "VALIDATION_FAILED");
  });

  test("AUTH-API-TC-019 – Login without Password", async ({ request }) => {
    test.skip(!loginConfirmed, "Login endpoint requires confirmation.");
    const api = new AuthenticationApi(request);
    await expectError(await request.post(`${api.baseUrl}/auth/sessions`, { data: { email: `missing.${randomUUID()}@example.com` } }), 400, "VALIDATION_FAILED");
  });

  test("AUTH-API-TC-020 – Login with unknown Email", async ({ request }) => {
    test.skip(!loginConfirmed, "Login endpoint requires confirmation.");
    const api = new AuthenticationApi(request);
    await expectError(await api.login({ email: `unknown.${randomUUID()}@example.com`, password: "Password1!" }), 401, "AUTHENTICATION_FAILED");
  });

  test("AUTH-API-TC-021 – Login with incorrect Password", async ({ request }) => {
    test.skip(!email, "Set AUTH_EXISTING_EMAIL for a synthetic SIT account.");
    test.skip(!loginConfirmed, "Login endpoint requires confirmation.");
    const api = new AuthenticationApi(request);
    const unknown = await api.login({ email: `unknown.${randomUUID()}@example.com`, password: "Password1!" });
    const wrongPassword = await api.login({ email: email!, password: "WrongPassword1!" });
    await expectError(unknown, 401, "AUTHENTICATION_FAILED");
    await expectError(wrongPassword, 401, "AUTHENTICATION_FAILED");
    expect((await unknown.json()).detail).toBe((await wrongPassword.json()).detail);
  });

  test("AUTH-API-TC-022 – Login Email normalization", async ({ request }) => {
    test.skip(!email || !password, "Set synthetic SIT credentials.");
    test.skip(!loginConfirmed, "Login endpoint requires confirmation.");
    const api = new AuthenticationApi(request);
    expect((await api.login({ email: ` ${email!.toUpperCase()} `, password: password! })).status()).toBe(200);
  });

  test("AUTH-API-TC-023 – Password must not be trimmed", async ({ request }) => {
    test.skip(!process.env.AUTH_WHITESPACE_EMAIL || !process.env.AUTH_WHITESPACE_PASSWORD, "Set dedicated whitespace-password SIT credentials.");
    test.skip(!loginConfirmed, "Login endpoint requires confirmation.");
    const api = new AuthenticationApi(request);
    expect((await api.login({ email: process.env.AUTH_WHITESPACE_EMAIL!, password: process.env.AUTH_WHITESPACE_PASSWORD! })).status()).toBe(200);
  });

  test("AUTH-API-TC-024 – Account locks after five consecutive failures", async ({ request }) => {
    test.skip(!lockoutEmail, "Set AUTH_LOCKOUT_EMAIL to a dedicated resettable SIT account.");
    test.skip(!loginConfirmed, "Login endpoint requires confirmation.");
    const api = new AuthenticationApi(request);
    const lockedEmail = lockoutEmail!;
    const responses = [];
    for (let attempt = 0; attempt < 5; attempt++) responses.push(await api.login({ email: lockedEmail, password: "WrongPassword1!" }));
    expect(responses.every((response) => response.status() === 401)).toBe(true);
    await expectError(await api.login({ email: lockedEmail, password: process.env.AUTH_LOCKED_PASSWORD ?? "Password1!" }), 401, "AUTHENTICATION_FAILED");
  });

  test("AUTH-API-TC-025 – Correct Password is rejected while account is locked", async ({ request }) => {
    test.skip(!process.env.AUTH_LOCKED_EMAIL || !process.env.AUTH_LOCKED_PASSWORD, "Set credentials for an account already locked in SIT.");
    test.skip(!loginConfirmed, "Login endpoint requires confirmation.");
    const api = new AuthenticationApi(request);
    await expectError(await api.login({ email: prelockedEmail!, password: prelockedPassword! }), 401, "AUTHENTICATION_FAILED");
  });

  test("AUTH-API-TC-026 – Logout current session", async ({ request }) => {
    test.skip(!email || !password, "Set synthetic SIT credentials.");
    test.skip(!loginConfirmed || !logoutConfirmed, "Login and Logout endpoints are marked proposed in API Contract v16.");
    const api = new AuthenticationApi(request);
    const login = await api.login({ email: email!, password: password! });
    expect(login.status()).toBe(200);
    const token = (await login.json()).accessToken as string;
    const logout = await api.logout(token);
    expect(logout.status()).toBe(204);
    expect(await logout.text()).toBe("");
  });

  test("AUTH-API-TC-027 – Logout without token", async ({ request }) => {
    test.skip(!logoutConfirmed, "Logout endpoint is marked proposed in API Contract v16.");
    const api = new AuthenticationApi(request);
    expect((await request.delete(`${api.baseUrl}/auth/sessions/current`)).status()).toBe(401);
  });

  test("AUTH-API-TC-028 – Logout with invalid token", async ({ request }) => {
    test.skip(!logoutConfirmed, "Logout endpoint is marked proposed in API Contract v16.");
    const api = new AuthenticationApi(request);
    const response = await request.delete(`${api.baseUrl}/auth/sessions/current`, { headers: { Authorization: "Bearer invalid-token" } });
    expect(response.status()).toBe(401);
  });

  test("AUTH-API-TC-029 – Revoked token cannot access protected API", async ({ request }) => {
    test.skip(!email || !password || !process.env.AUTH_PROTECTED_ENDPOINT, "Set synthetic credentials and AUTH_PROTECTED_ENDPOINT to a confirmed protected API path.");
    test.skip(!loginConfirmed || !logoutConfirmed, "Login and Logout endpoints require confirmation.");
    const api = new AuthenticationApi(request);
    const login = await api.login({ email: email!, password: password! });
    const token = (await login.json()).accessToken as string;
    expect((await api.logout(token)).status()).toBe(204);
    const protectedUrl = `${environment.apiBaseUrl.replace(/\/+$/, "")}${process.env.AUTH_PROTECTED_ENDPOINT}`;
    const response = await request.get(protectedUrl, { headers: { Authorization: `Bearer ${token}` } });
    expect(response.status()).toBe(401);
  });
});
