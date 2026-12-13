import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { AuthenticationApi } from "../../../api-clients/authentication/authentication.api.js";

const loginConfirmed = process.env.AUTH_LOGIN_ENDPOINT_CONFIRMED === "true";
const logoutConfirmed = process.env.AUTH_LOGOUT_ENDPOINT_CONFIRMED === "true";

async function expectError(response: { status(): number; json(): Promise<any> }, status: number, code?: string) {
  expect(response.status()).toBe(status);
  if (code) expect((await response.json()).errorCode).toBe(code);
}

// Every test that needs an account registers its own disposable synthetic user (see registerUser below),
// so the suite does not depend on pre-provisioned or pre-locked SIT accounts.
test.describe("Authentication API – Login and Logout (Confluence AUTH-API-TC-017..029)", () => {
  test.skip(process.env.RUN_AUTH_API !== "true", "Set RUN_AUTH_API=true after the API environment is ready.");
  test("AUTH-API-TC-017 – Login with valid credentials", async ({ request }) => {
    test.skip(!loginConfirmed, "Login endpoint is marked proposed in API Contract v16; set AUTH_LOGIN_ENDPOINT_CONFIRMED=true only after confirmation.");
    const api = new AuthenticationApi(request);
    const response = await api.login(await registerUser(api));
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
    test.skip(!loginConfirmed, "Login endpoint requires confirmation.");
    const api = new AuthenticationApi(request);
    const user = await registerUser(api);
    const unknown = await api.login({ email: `unknown.${randomUUID()}@example.com`, password: "Password1!" });
    const wrongPassword = await api.login({ email: user.email, password: "WrongPassword1!" });
    await expectError(unknown, 401, "AUTHENTICATION_FAILED");
    await expectError(wrongPassword, 401, "AUTHENTICATION_FAILED");
    expect((await unknown.json()).detail).toBe((await wrongPassword.json()).detail);
  });

  test("AUTH-API-TC-022 – Login Email normalization", async ({ request }) => {
    test.skip(!loginConfirmed, "Login endpoint requires confirmation.");
    const api = new AuthenticationApi(request);
    const user = await registerUser(api);
    expect((await api.login({ email: ` ${user.email.toUpperCase()} `, password: user.password })).status()).toBe(200);
  });

  test("AUTH-API-TC-023 – Password must not be trimmed", async ({ request }) => {
    test.skip(!loginConfirmed, "Login endpoint requires confirmation.");
    const api = new AuthenticationApi(request);
    const user = await registerUser(api, " Password1! ");
    expect((await api.login(user)).status(), "exact Password with surrounding spaces").toBe(200);
    await expectError(await api.login({ email: user.email, password: user.password.trim() }), 401, "AUTHENTICATION_FAILED");
  });

  test("AUTH-API-TC-024 – Account locks after five consecutive failures", async ({ request }) => {
    test.skip(!loginConfirmed, "Login endpoint requires confirmation.");
    const api = new AuthenticationApi(request);
    const user = await registerUser(api);
    const responses = [];
    for (let attempt = 0; attempt < 5; attempt++) responses.push(await api.login({ email: user.email, password: "WrongPassword1!" }));
    expect(responses.every((response) => response.status() === 401)).toBe(true);
    await expectError(await api.login(user), 401, "AUTHENTICATION_FAILED");
  });

  test("AUTH-API-TC-025 – Correct Password is rejected while account is locked", async ({ request }) => {
    test.skip(!loginConfirmed, "Login endpoint requires confirmation.");
    const api = new AuthenticationApi(request);
    const user = await registerUser(api);
    for (let attempt = 0; attempt < 5; attempt++) await api.login({ email: user.email, password: "WrongPassword1!" });
    // Account is now locked: the correct Password is rejected on every further attempt within the lock window.
    for (let attempt = 0; attempt < 2; attempt++) await expectError(await api.login(user), 401, "AUTHENTICATION_FAILED");
  });

  test("AUTH-API-TC-026 – Logout current session", async ({ request }) => {
    test.skip(!loginConfirmed || !logoutConfirmed, "Login and Logout endpoints are marked proposed in API Contract v16.");
    const api = new AuthenticationApi(request);
    const login = await api.login(await registerUser(api));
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
    // Protected path defaults to /accounts; override with AUTH_PROTECTED_ENDPOINT.
    test.skip(!loginConfirmed || !logoutConfirmed, "Login and Logout endpoints require confirmation.");
    const api = new AuthenticationApi(request);
    const login = await api.login(await registerUser(api));
    const token = (await login.json()).accessToken as string;
    expect((await api.getProtected(token)).status(), "protected API before Logout").toBe(200);
    expect((await api.logout(token)).status()).toBe(204);
    const response = await api.getProtected(token);
    expect(response.status()).toBe(401);
  });

  // ---- Added in Confluence v0.2 (gap analysis against URD-PFM-001 v14 / API Contract v16) ----
  // Self-contained: each test registers its own synthetic user instead of using shared SIT accounts.

  test("AUTH-API-TC-047 – Login Email over 254 characters is rejected", async ({ request }) => {
    test.skip(!loginConfirmed, "Login endpoint requires confirmation (AUTH_LOGIN_ENDPOINT_CONFIRMED=true).");
    const api = new AuthenticationApi(request);
    await expectError(await api.login({ email: `${"a".repeat(243)}@example.com`, password: "Password1!" }), 400, "VALIDATION_FAILED");
  });

  test("AUTH-API-TC-048 – Login with malformed JSON body", async ({ request }) => {
    test.skip(!loginConfirmed, "Login endpoint requires confirmation (AUTH_LOGIN_ENDPOINT_CONFIRMED=true).");
    const api = new AuthenticationApi(request);
    const response = await request.post(`${api.baseUrl}/auth/sessions`, {
      data: '{"email":',
      headers: { "Content-Type": "application/json", Accept: "application/json" },
    });
    await expectError(response, 400, "REQUEST_BODY_INVALID");
  });

  test("AUTH-API-TC-049 – Successful Login resets the failed-attempt counter", async ({ request }) => {
    test.skip(!loginConfirmed, "Login endpoint requires confirmation (AUTH_LOGIN_ENDPOINT_CONFIRMED=true).");
    const api = new AuthenticationApi(request);
    const user = await registerUser(api);
    for (let attempt = 0; attempt < 4; attempt++) {
      await expectError(await api.login({ email: user.email, password: "WrongPassword1!" }), 401, "AUTHENTICATION_FAILED");
    }
    expect((await api.login(user)).status(), "login after 4 failures").toBe(200);
    // Counter restarted: one more failure must not lock the account.
    await expectError(await api.login({ email: user.email, password: "WrongPassword1!" }), 401, "AUTHENTICATION_FAILED");
    expect((await api.login(user)).status(), "account must not be locked").toBe(200);
  });

  test("AUTH-API-TC-050 – Account unlocks after the 15-minute lock window", async ({ request }) => {
    test.skip(!loginConfirmed, "Login endpoint requires confirmation (AUTH_LOGIN_ENDPOINT_CONFIRMED=true).");
    test.skip(process.env.AUTH_RUN_LOCK_EXPIRY !== "true", "Slow (~15 min): set AUTH_RUN_LOCK_EXPIRY=true to run.");
    test.setTimeout(20 * 60_000);
    const api = new AuthenticationApi(request);
    const user = await registerUser(api);
    for (let attempt = 0; attempt < 5; attempt++) await api.login({ email: user.email, password: "WrongPassword1!" });
    await expectError(await api.login(user), 401, "AUTHENTICATION_FAILED");
    await new Promise((resolve) => setTimeout(resolve, 15 * 60_000 + 30_000));
    expect((await api.login(user)).status(), "login after lock expiry").toBe(200);
  });

  test("AUTH-API-TC-051 – Logout twice with the same token", async ({ request }) => {
    test.skip(!loginConfirmed || !logoutConfirmed, "Login and Logout endpoints are marked proposed in API Contract v16.");
    const api = new AuthenticationApi(request);
    const user = await registerUser(api);
    const token = (await (await api.login(user)).json()).accessToken as string;
    expect((await api.logout(token)).status()).toBe(204);
    expect((await api.logout(token)).status(), "second Logout with revoked session").toBe(401);
  });

  test("AUTH-API-TC-052 – Locked-account response is identical to invalid credentials", async ({ request }) => {
    test.skip(!loginConfirmed, "Login endpoint requires confirmation (AUTH_LOGIN_ENDPOINT_CONFIRMED=true).");
    const api = new AuthenticationApi(request);
    const user = await registerUser(api);
    for (let attempt = 0; attempt < 5; attempt++) await api.login({ email: user.email, password: "WrongPassword1!" });
    const locked = await api.login(user);
    const unknown = await api.login({ email: `unknown.${randomUUID()}@example.com`, password: "Password1!" });
    expect(locked.status()).toBe(401);
    expect(unknown.status()).toBe(401);
    // Compare the disclosed fields only; per-request fields such as timestamps may differ.
    const pick = ({ status, title, detail, errorCode }: Record<string, unknown>) => ({ status, title, detail, errorCode });
    expect(pick(await locked.json())).toEqual(pick(await unknown.json()));
  });
});

async function registerUser(api: AuthenticationApi, password = "Password1!") {
  const user = { email: `api.${randomUUID()}@example.com`, password };
  const response = await api.register({ fullName: "PFM API Automation User", ...user, confirmPassword: user.password });
  expect(response.status(), `precondition: register synthetic user\n${await response.text()}`).toBe(201);
  return user;
}
