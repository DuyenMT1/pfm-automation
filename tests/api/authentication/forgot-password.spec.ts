import { test, expect } from "../../../fixtures/api.fixture.js";
import { environment } from "../../../config/env.js";
import { createValidRegistrationData } from "../../../test-data/auth/registration.data.js";
import {
  createUnknownEmail,
  forgotPasswordExpectedMessage,
} from "../../../test-data/auth/forgot-password.data.js";

type ProblemDetails = {
  status?: number;
  errorCode?: string;
  fieldErrors?: unknown[];
};

test.describe("Forgot Password API", () => {
  // FORGOT-API-001
  test("FORGOT-API-001 - Registered email receives generic accepted response", async ({ authApi }) => {
    const user = createValidRegistrationData();
    const registration = await authApi.registration(user);
    expect(registration.status()).toBe(201);

    const response = await authApi.forgotPassword({ email: user.email });
    expect(response.status()).toBe(202);

    const body = await response.json();
    expect(body).toEqual({ message: forgotPasswordExpectedMessage });
  });

  // FORGOT-API-002
  test("FORGOT-API-002 - Unknown email receives the same generic response", async ({ authApi }) => {
    const response = await authApi.forgotPassword({ email: createUnknownEmail() });
    expect(response.status()).toBe(202);

    const body = await response.json();
    expect(body).toEqual({ message: forgotPasswordExpectedMessage });
  });

  // FORGOT-API-003
  test("FORGOT-API-003 - Email is required", async ({ authApi }) => {
    const response = await authApi.forgotPassword({});
    expect(response.status()).toBe(400);

    const body = (await response.json()) as ProblemDetails;
    expect(body.status).toBe(400);
    expect(body.errorCode).toBe("VALIDATION_FAILED");
    expect(Array.isArray(body.fieldErrors)).toBe(true);
  });

  // FORGOT-API-004
  test("FORGOT-API-004 - Invalid email format is rejected", async ({ authApi }) => {
    const response = await authApi.forgotPassword({ email: "invalid-email" });
    expect(response.status()).toBe(400);

    const body = (await response.json()) as ProblemDetails;
    expect(body.status).toBe(400);
    expect(body.errorCode).toBe("VALIDATION_FAILED");
    expect(Array.isArray(body.fieldErrors)).toBe(true);
  });

  // FORGOT-API-005
  test("FORGOT-API-005 - Malformed JSON is rejected", async ({ request }) => {
    const response = await request.post(
      `${environment.apiBaseUrl}/api/v1/auth/password-reset-requests`,
      {
        data: '{"email":',
        headers: { "Content-Type": "application/json", Accept: "application/json" },
      },
    );
    expect(response.status()).toBe(400);

    const body = (await response.json()) as ProblemDetails;
    expect(body.status).toBe(400);
    expect(body.errorCode).toBe("REQUEST_BODY_INVALID");
  });
});
