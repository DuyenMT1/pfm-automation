import { test, expect } from "../../../fixtures/api.fixture.js";
import type { APIRequestContext, APIResponse } from "@playwright/test";
import type { LoginRequest } from "../../../types/auth.types.js";
import type { AuthApiClient } from "../../../api-clients/auth-api.client.js";
import { createValidRegistrationData } from "../../../test-data/auth/registration.data.js";
import { invalidLoginData } from "../../../test-data/auth/login.data.js";
import { environment } from "../../../config/env.js";

const LOGIN_ENDPOINT = "/api/v1/auth/sessions";

type ProblemDetails = {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  errorCode?: string;
  fieldErrors?: Array<{ field?: string; message?: string }>;
};

type TestCredentials = {
  email: string;
  password: string;
};

async function createRegisteredUser(
  authApi: Pick<AuthApiClient, "registration">,
): Promise<TestCredentials> {
  const registrationData = createValidRegistrationData();
  const response = await authApi.registration(registrationData);

  expect(response.status(), "Precondition: user registration must succeed").toBe(201);

  return {
    email: registrationData.email,
    password: registrationData.password,
  };
}

async function assertProblem(
  response: APIResponse,
  expectedStatus: number,
  expectedErrorCode?: string,
): Promise<ProblemDetails> {
  expect(response.status()).toBe(expectedStatus);
  const body = (await response.json()) as ProblemDetails;

  expect(body.status).toBe(expectedStatus);
  expect(body.type).toBeTruthy();
  expect(body.title).toBeTruthy();
  expect(body.detail).toBeTruthy();

  if (expectedErrorCode) {
    expect(body.errorCode).toBe(expectedErrorCode);
  }

  return body;
}

async function assertAuthenticationFailed(response: APIResponse): Promise<ProblemDetails> {
  return assertProblem(response, 401, "AUTHENTICATION_FAILED");
}

async function rawLogin(
  request: APIRequestContext,
  body: string,
): Promise<APIResponse> {
  return request.post(`${environment.apiBaseUrl}${LOGIN_ENDPOINT}`, {
    data: body,
    headers: { "Content-Type": "application/json", Accept: "application/json" },
  });
}

test.describe("Login API - USER-02", () => {
  test.describe("Positive & Normalization", () => {
    // LOGIN-API-001
    test("LOGIN-API-001 - Login successfully with valid credentials", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      const response = await authApi.login(user);

      expect(response.status()).toBe(200);
      const body = await response.json();

      expect(body.accessToken).toEqual(expect.any(String));
      expect(body.accessToken.length).toBeGreaterThan(0);
      expect(body.tokenType).toBe("Bearer");
      expect(body.sessionExpiresAt).toEqual(expect.any(String));
    });

    // LOGIN-API-002
    test("LOGIN-API-002 - Login email is case-insensitive", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      const response = await authApi.login({ ...user, email: user.email.toUpperCase() });

      expect(response.status()).toBe(200);
      expect((await response.json()).accessToken).toBeTruthy();
    });

    // LOGIN-API-003
    test("LOGIN-API-003 - Login email is trimmed", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      const response = await authApi.login({ ...user, email: `  ${user.email}  ` });

      expect(response.status()).toBe(200);
    });

    // LOGIN-API-004
    test("LOGIN-API-004 - Password is verified exactly as registered", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      const response = await authApi.login(user);

      expect(response.status()).toBe(200);
    });

    // LOGIN-API-005
    test("LOGIN-API-005 - Password whitespace is not trimmed", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      const response = await authApi.login({ ...user, password: ` ${user.password} ` });

      await assertAuthenticationFailed(response);
    });

    // LOGIN-API-006
    test.fixme("LOGIN-API-006 - Legacy password is not revalidated against registration complexity", async () => {
      // Requires a seeded legacy account whose password does not meet the current
      // Registration complexity policy. Login must verify its stored password hash only.
    });

    // LOGIN-API-007
    test("LOGIN-API-007 - Login immediately after registration without email verification", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      const response = await authApi.login(user);

      expect(response.status()).toBe(200);
    });

    // LOGIN-API-008
    test("LOGIN-API-008 - Successful login returns session information", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      const startedAt = Date.now();
      const response = await authApi.login(user);

      expect(response.status()).toBe(200);
      const body = await response.json();
      const expiresAt = Date.parse(body.sessionExpiresAt);

      expect(Number.isFinite(expiresAt)).toBe(true);
      expect(expiresAt).toBeGreaterThan(Date.now());
      expect(expiresAt).toBeLessThanOrEqual(startedAt + 24 * 60 * 60 * 1000 + 5000);
    });

    // LOGIN-API-009
    test("LOGIN-API-009 - Successful login resets consecutive failed attempts", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);

      await assertAuthenticationFailed(await authApi.login({ ...user, password: "WrongPassword1!" }));
      expect((await authApi.login(user)).status()).toBe(200);

      // After the successful login, four more failures must not lock the account.
      for (let attempt = 1; attempt <= 4; attempt += 1) {
        await assertAuthenticationFailed(
          await authApi.login({ ...user, password: "WrongPassword1!" }),
        );
      }

      expect((await authApi.login(user)).status()).toBe(200);
    });

    // LOGIN-API-010
    test.fixme("LOGIN-API-010 - Login succeeds after lockout has expired", async () => {
      // Requires a controlled clock or a 15-minute wait; do not make this a
      // long-running test in the regular API suite.
    });
  });

  test.describe("Negative & Validation", () => {
    // LOGIN-API-011
    test("LOGIN-API-011 - Email is missing", async ({ authApi }) => {
      const response = await authApi.login({ password: "Password1!" } as LoginRequest);
      await assertProblem(response, 400, "VALIDATION_FAILED");
    });

    // LOGIN-API-012
    test("LOGIN-API-012 - Email is null or empty", async ({ authApi }) => {
      for (const email of [null, ""]) {
        const response = await authApi.login({ email, password: "Password1!" } as LoginRequest);
        await assertProblem(response, 400, "VALIDATION_FAILED");
      }
    });

    // LOGIN-API-013
    test("LOGIN-API-013 - Email has invalid format", async ({ authApi }) => {
      const response = await authApi.login({ email: "invalid-email", password: "Password1!" });
      await assertProblem(response, 400, "VALIDATION_FAILED");
    });

    // LOGIN-API-014
    test("LOGIN-API-014 - Email exceeds 254 characters", async ({ authApi }) => {
      const response = await authApi.login({
        email: `${"a".repeat(245)}@example.com`,
        password: "Password1!",
      });
      await assertProblem(response, 400, "VALIDATION_FAILED");
    });

    // LOGIN-API-015
    test("LOGIN-API-015 - Password is missing", async ({ authApi }) => {
      const response = await authApi.login({ email: "user@example.com" } as LoginRequest);
      await assertProblem(response, 400, "VALIDATION_FAILED");
    });

    // LOGIN-API-016
    test("LOGIN-API-016 - Password is null or empty", async ({ authApi }) => {
      for (const password of [null, ""]) {
        const response = await authApi.login({ email: "user@example.com", password } as LoginRequest);
        await assertProblem(response, 400, "VALIDATION_FAILED");
      }
    });

    // LOGIN-API-017
    test("LOGIN-API-017 - Email does not exist", async ({ authApi }) => {
      const response = await authApi.login(invalidLoginData.wrongEmail);
      await assertAuthenticationFailed(response);
    });

    // LOGIN-API-018
    test("LOGIN-API-018 - Existing email with incorrect password", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      const response = await authApi.login({ ...user, password: "WrongPassword1!" });
      await assertAuthenticationFailed(response);
    });

    // LOGIN-API-019
    test("LOGIN-API-019 - Unknown email and wrong password return the same public error", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      const unknownResponse = await authApi.login({
        email: `unknown.${Date.now()}@example.com`,
        password: user.password,
      });
      const wrongPasswordResponse = await authApi.login({
        email: user.email,
        password: "WrongPassword1!",
      });

      const unknownBody = await assertAuthenticationFailed(unknownResponse);
      const wrongPasswordBody = await assertAuthenticationFailed(wrongPasswordResponse);

      expect(unknownBody.errorCode).toBe(wrongPasswordBody.errorCode);
      expect(unknownBody.detail).toBe(wrongPasswordBody.detail);
      expect(unknownBody.title).toBe(wrongPasswordBody.title);
    });

    // LOGIN-API-020
    test("LOGIN-API-020 - Request body is malformed JSON", async ({ request }) => {
      const response = await rawLogin(request, '{"email":');
      await assertProblem(response, 400, "REQUEST_BODY_INVALID");
    });

    // LOGIN-API-021
    test("LOGIN-API-021 - Request body is empty", async ({ request }) => {
      const response = await rawLogin(request, "");
      await assertProblem(response, 400, "REQUEST_BODY_INVALID");
    });

    // LOGIN-API-022
    test("LOGIN-API-022 - Email or password has an invalid data type", async ({ authApi }) => {
      for (const body of [
        { email: 12345, password: "Password1!" },
        { email: "user@example.com", password: 12345 },
      ]) {
        const response = await authApi.login(body as unknown as LoginRequest);
        await assertProblem(response, 400, "VALIDATION_FAILED");
      }
    });
  });

  test.describe("Failed Login & Lockout", () => {
    // LOGIN-API-023
    test("LOGIN-API-023 - First incorrect password is rejected", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      await assertAuthenticationFailed(
        await authApi.login({ ...user, password: "WrongPassword1!" }),
      );
    });

    // LOGIN-API-024
    test("LOGIN-API-024 - Four consecutive incorrect passwords do not lock the account", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      for (let attempt = 0; attempt < 4; attempt += 1) {
        await assertAuthenticationFailed(
          await authApi.login({ ...user, password: "WrongPassword1!" }),
        );
      }
      expect((await authApi.login(user)).status()).toBe(200);
    });

    // LOGIN-API-025
    test("LOGIN-API-025 - Fifth consecutive incorrect password triggers lockout", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await assertAuthenticationFailed(
          await authApi.login({ ...user, password: "WrongPassword1!" }),
        );
      }
      await assertAuthenticationFailed(await authApi.login(user));
    });

    // LOGIN-API-026
    test("LOGIN-API-026 - Correct password is rejected during lockout", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await assertAuthenticationFailed(
          await authApi.login({ ...user, password: "WrongPassword1!" }),
        );
      }
      await assertAuthenticationFailed(await authApi.login(user));
    });

    // LOGIN-API-027
    test("LOGIN-API-027 - Incorrect password during lockout returns generic authentication error", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      for (let attempt = 0; attempt < 5; attempt += 1) {
        await assertAuthenticationFailed(
          await authApi.login({ ...user, password: "WrongPassword1!" }),
        );
      }
      const response = await authApi.login({ ...user, password: "AnotherWrong1!" });
      await assertAuthenticationFailed(response);
    });

    // LOGIN-API-028
    test.fixme("LOGIN-API-028 - Login succeeds immediately after the 15-minute lockout expires", async () => {
      // Requires controllable application time or waiting for the full lockout duration.
    });

    // LOGIN-API-029
    test("LOGIN-API-029 - Successful login resets failed-login counter", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      await assertAuthenticationFailed(
        await authApi.login({ ...user, password: "WrongPassword1!" }),
      );
      expect((await authApi.login(user)).status()).toBe(200);
      for (let attempt = 0; attempt < 4; attempt += 1) {
        await assertAuthenticationFailed(
          await authApi.login({ ...user, password: "WrongPassword1!" }),
        );
      }
      expect((await authApi.login(user)).status()).toBe(200);
    });

    // LOGIN-API-030
    test("LOGIN-API-030 - Correct login before the fifth failure is accepted", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      await assertAuthenticationFailed(
        await authApi.login({ ...user, password: "WrongPassword1!" }),
      );
      expect((await authApi.login(user)).status()).toBe(200);
    });

    // LOGIN-API-031
    test("LOGIN-API-031 - Lockout of one user does not affect another user", async ({ authApi }) => {
      const lockedUser = await createRegisteredUser(authApi);
      const activeUser = await createRegisteredUser(authApi);

      for (let attempt = 0; attempt < 5; attempt += 1) {
        await assertAuthenticationFailed(
          await authApi.login({ ...lockedUser, password: "WrongPassword1!" }),
        );
      }

      expect((await authApi.login(activeUser)).status()).toBe(200);
    });

    // LOGIN-API-032
    test.fixme("LOGIN-API-032 - Lockout start/end boundary is exactly 15 minutes", async () => {
      // Needs a controlled clock or backend test support to verify exact boundary behavior.
    });
  });

  test.describe("Session & Token", () => {
    // LOGIN-API-033
    test("LOGIN-API-033 - Login response contains contract-required fields", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      const response = await authApi.login(user);
      expect(response.status()).toBe(200);

      const body = await response.json();
      expect(body).toHaveProperty("accessToken");
      expect(body).toHaveProperty("tokenType");
      expect(body).toHaveProperty("sessionExpiresAt");
    });

    // LOGIN-API-034
    test("LOGIN-API-034 - Token type is Bearer", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      const response = await authApi.login(user);
      expect(response.status()).toBe(200);
      expect((await response.json()).tokenType).toBe("Bearer");
    });

    // LOGIN-API-035
    test("LOGIN-API-035 - Session expiry does not exceed 24 hours", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      const startedAt = Date.now();
      const response = await authApi.login(user);
      expect(response.status()).toBe(200);

      const body = await response.json();
      const expiresAt = Date.parse(body.sessionExpiresAt);
      expect(Number.isFinite(expiresAt)).toBe(true);
      expect(expiresAt).toBeGreaterThan(Date.now());
      expect(expiresAt).toBeLessThanOrEqual(startedAt + 24 * 60 * 60 * 1000 + 5000);
    });

    // LOGIN-API-036
    test.fixme("LOGIN-API-036 - Failed login with unknown email does not create Auth Session", async () => {
      // Requires read-only Database/session inspection access.
    });

    // LOGIN-API-037
    test.fixme("LOGIN-API-037 - Failed login with wrong password does not create Auth Session", async () => {
      // Requires read-only Database/session inspection access.
    });

    // LOGIN-API-038
    test.fixme("LOGIN-API-038 - Login during lockout does not create Auth Session", async () => {
      // Requires read-only Database/session inspection access.
    });

    // LOGIN-API-039
    test("LOGIN-API-039 - Two successful logins return distinct access tokens", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      const firstResponse = await authApi.login(user);
      const secondResponse = await authApi.login(user);

      expect(firstResponse.status()).toBe(200);
      expect(secondResponse.status()).toBe(200);

      const firstBody = await firstResponse.json();
      const secondBody = await secondResponse.json();
      expect(firstBody.accessToken).toBeTruthy();
      expect(secondBody.accessToken).toBeTruthy();
      expect(firstBody.accessToken).not.toBe(secondBody.accessToken);
    });

    // LOGIN-API-040
    test("LOGIN-API-040 - Tokens from two users are not identical", async ({ authApi }) => {
      const userA = await createRegisteredUser(authApi);
      const userB = await createRegisteredUser(authApi);
      const [responseA, responseB] = await Promise.all([
        authApi.login(userA),
        authApi.login(userB),
      ]);

      expect(responseA.status()).toBe(200);
      expect(responseB.status()).toBe(200);
      expect((await responseA.json()).accessToken).not.toBe(
        (await responseB.json()).accessToken,
      );
    });

    // LOGIN-API-041
    test.fixme("LOGIN-API-041 - User A cannot access User B financial data", async () => {
      // Protected resource endpoint is outside the Login API contract.
      // Add this test after the target endpoint and ownership contract are available.
    });

    // LOGIN-API-042
    test("LOGIN-API-042 - Failed login response does not expose credential secrets", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      const response = await authApi.login({ ...user, password: "WrongPassword1!" });
      const body = await assertAuthenticationFailed(response);
      const serialized = JSON.stringify(body).toLowerCase();

      expect(serialized).not.toContain(user.password.toLowerCase());
      expect(serialized).not.toContain("password_hash");
      expect(body).not.toHaveProperty("accessToken");
      expect(body).not.toHaveProperty("refreshToken");
    });

    // LOGIN-API-043
    test.fixme("LOGIN-API-043 - Password and raw token are not written to application logs", async () => {
      // Requires application log access and a correlation ID for the test request.
    });
  });

  test.describe("Rate Limiting & Security", () => {
    // LOGIN-API-044
    test.fixme("LOGIN-API-044 - Repeated login requests from the same IP are rate limited", async () => {
      // Rate-limit threshold, time window and response behavior are not specified yet.
    });

    // LOGIN-API-045
    test.fixme("LOGIN-API-045 - Rate limiting behavior across multiple IPs is verified", async () => {
      // Requires multi-IP test infrastructure and confirmed rate-limit scope.
    });

    // LOGIN-API-046
    test.fixme("LOGIN-API-046 - Rate-limit response returns 429 RATE_LIMITED", async () => {
      // Confirm threshold and Retry-After contract with BA/Developer before asserting.
    });

    // LOGIN-API-047
    test("LOGIN-API-047 - Login endpoint is public and does not require Authorization", async ({ authApi, request }) => {
      const user = await createRegisteredUser(authApi);
      const response = await request.post(`${environment.apiBaseUrl}${LOGIN_ENDPOINT}`, {
        data: user,
        headers: { "Content-Type": "application/json", Accept: "application/json" },
      });

      expect(response.status()).toBe(200);
    });

    // LOGIN-API-048
    test("LOGIN-API-048 - Failed login does not return raw credential values", async ({ authApi }) => {
      const user = await createRegisteredUser(authApi);
      const response = await authApi.login({ ...user, password: "WrongPassword1!" });
      const body = await assertAuthenticationFailed(response);
      const serialized = JSON.stringify(body);

      expect(serialized).not.toContain(user.email);
      expect(serialized).not.toContain(user.password);
    });

    // LOGIN-API-049
    test.fixme("LOGIN-API-049 - Authentication error does not reveal account existence through timing", async () => {
      // Timing-side-channel assessment needs a defined sampling method and threshold.
    });

    // LOGIN-API-050
    test.fixme("LOGIN-API-050 - Repeated failed login attempts never create Auth Sessions", async () => {
      // Requires Database/session inspection; API response alone cannot prove that no
      // server-side session record was created.
    });
  });
});
