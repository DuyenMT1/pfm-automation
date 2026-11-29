import { test, expect } from "../../../fixtures/api.fixture.js";
import {
  createValidRegistrationData,
  registrationValidationCases,
  registrationBoundaryData,
} from "../../../test-data/auth/registration.data.js";
import { environment } from "../../../config/env.js";
import type { APIResponse } from "@playwright/test";

const REGISTRATION_ENDPOINT = "/api/v1/auth/registrations";

type ProblemDetails = {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  errorCode?: string;
  fieldErrors?: Array<{
    field?: string;
    message?: string;
  }>;
};

async function expectProblem(
  response: APIResponse,
  _status: number,
): Promise<void> {
  // Helper placeholder is intentionally not used.
}

// Dùng helper này cho các response lỗi.
async function assertErrorResponse(
  response: { status: () => number; json: () => Promise<unknown> },
  expectedStatus: number,
  expectedErrorCode?: string,
): Promise<ProblemDetails> {
  expect(response.status()).toBe(expectedStatus);

  const body = (await response.json()) as ProblemDetails;

  expect(body).toHaveProperty("status", expectedStatus);
  expect(body).toHaveProperty("type");
  expect(body).toHaveProperty("title");
  expect(body).toHaveProperty("detail");

  if (expectedErrorCode) {
    expect(body.errorCode).toBe(expectedErrorCode);
  }

  return body;
}

test.describe("Registration API - USER-01", () => {
  test.describe("Positive & Boundary", () => {
    // REG-API-001
    test("REG-API-001 - Register successfully", async ({ authApi }) => {
      const requestData = createValidRegistrationData();

      const response = await authApi.registration(requestData);

      expect(response.status()).toBe(201);

      const body = await response.json();

      expect(body).toHaveProperty("userId");
      expect(body).toHaveProperty("message", "Registration successful.");
    });

    // REG-API-002
    test("REG-API-002 - fullName contains spaces between words", async ({
      authApi,
    }) => {
      const requestData = createValidRegistrationData({
        fullName: "Nguyen Van Automation",
      });

      const response = await authApi.registration(requestData);

      expect(response.status()).toBe(201);

      const body = await response.json();
      expect(body.userId).toBeTruthy();
    });

    // REG-API-003
    test("REG-API-003 - Email contains uppercase characters", async ({
      authApi,
    }) => {
      const data = createValidRegistrationData();

      const requestData = {
        ...data,
        email: data.email.toUpperCase(),
      };

      const response = await authApi.registration(requestData);

      expect(response.status()).toBe(201);

      const body = await response.json();
      expect(body.userId).toBeTruthy();
    });

    // REG-API-004
    test("REG-API-004 - Email contains leading and trailing spaces", async ({
      authApi,
    }) => {
      const data = createValidRegistrationData();

      const response = await authApi.registration({
        ...data,
        email: `  ${data.email}  `,
      });

      expect(response.status()).toBe(201);
    });

    // REG-API-005
    test("REG-API-005 - Password has exactly 8 valid characters", async ({
      authApi,
    }) => {
      const response = await authApi.registration(
        createValidRegistrationData({
          password: "Aa1!abcd",
          confirmPassword: "Aa1!abcd",
        }),
      );

      expect(response.status()).toBe(201);
    });

    // REG-API-006
    test("REG-API-006 - Password has exactly 64 valid characters", async ({
      authApi,
    }) => {
      const password = registrationBoundaryData.password64;

      expect(password).toHaveLength(64);

      const response = await authApi.registration(
        createValidRegistrationData({
          password,
          confirmPassword: password,
        }),
      );

      expect(response.status()).toBe(201);
    });

    // REG-API-007
    test("REG-API-007 - fullName has exactly 255 characters", async ({
      authApi,
    }) => {
      const response = await authApi.registration(
        createValidRegistrationData({
          fullName: "A".repeat(255),
        }),
      );

      expect(response.status()).toBe(201);
    });

    // REG-API-008
    test("REG-API-008 - Email has exactly 254 characters", async ({
      authApi,
    }) => {
      const response = await authApi.registration(
        createValidRegistrationData({
          email: registrationBoundaryData.email254,
        }),
      );

      expect(registrationBoundaryData.email254).toHaveLength(254);
      expect(response.status()).toBe(201);
    });

    // REG-API-009
    test.fixme("REG-API-009 - Verify 22 Default Categories are created", async () => {
      // Requires Database/API verification helper.
      // Expected:
      // - 12 categories with category_group = EXPENSE
      // - 6 categories with category_group = INCOME
      // - 4 categories with category_group = DEBT
      // - All categories belong to the newly registered user.
    });

    // REG-API-010
    test("REG-API-010 - Registration does not return authentication tokens", async ({
      authApi,
    }) => {
      const response = await authApi.registration(
        createValidRegistrationData(),
      );

      expect(response.status()).toBe(201);

      const body = await response.json();

      expect(body).not.toHaveProperty("accessToken");
      expect(body).not.toHaveProperty("refreshToken");
      expect(body).not.toHaveProperty("token");
      expect(body).not.toHaveProperty("jwt");
    });
  });

  test.describe("Required Fields & Validation", () => {
    for (const tc of registrationValidationCases) {
      test(`${tc.id} - ${tc.scenario}`, async ({ authApi }) => {
        const response = await authApi.registration(tc.body);

        const body = await assertErrorResponse(
          response,
          tc.expectedStatus,
          tc.expectedErrorCode,
        );

        if (tc.expectedField) {
          expect(JSON.stringify(body)).toContain(tc.expectedField);
        }
      });
    }
  });

  test.describe("Duplicate, Data Integrity & Security", () => {
    // REG-API-031
    test("REG-API-031 - Register with an existing email", async ({
      authApi,
    }) => {
      const requestData = createValidRegistrationData();

      const firstResponse = await authApi.registration(requestData);
      expect(firstResponse.status()).toBe(201);

      const duplicateResponse = await authApi.registration(requestData);

      await assertErrorResponse(
        duplicateResponse,
        409,
        "EMAIL_ALREADY_REGISTERED",
      );
    });

    // REG-API-032
    test("REG-API-032 - Duplicate email with different letter case", async ({
      authApi,
    }) => {
      const requestData = createValidRegistrationData();

      const firstResponse = await authApi.registration(requestData);
      expect(firstResponse.status()).toBe(201);

      const duplicateResponse = await authApi.registration({
        ...requestData,
        email: requestData.email.toUpperCase(),
      });

      await assertErrorResponse(
        duplicateResponse,
        409,
        "EMAIL_ALREADY_REGISTERED",
      );
    });

    // REG-API-033
    test("REG-API-033 - Duplicate email with leading/trailing spaces", async ({
      authApi,
    }) => {
      const requestData = createValidRegistrationData();

      const firstResponse = await authApi.registration(requestData);
      expect(firstResponse.status()).toBe(201);

      const duplicateResponse = await authApi.registration({
        ...requestData,
        email: ` ${requestData.email} `,
      });

      await assertErrorResponse(
        duplicateResponse,
        409,
        "EMAIL_ALREADY_REGISTERED",
      );
    });

    // REG-API-034
    test("REG-API-034 - Concurrent registration with the same email", async ({
      authApi,
    }) => {
      const requestData = createValidRegistrationData();

      const [response1, response2] = await Promise.all([
        authApi.registration(requestData),
        authApi.registration(requestData),
      ]);

      const statuses = [response1.status(), response2.status()].sort();

      expect(statuses).toEqual([201, 409]);

      const bodies = await Promise.all([response1.json(), response2.json()]);

      const successfulBody = bodies.find((body) => "userId" in body);

      expect(successfulBody).toBeTruthy();
    });

    // REG-API-035
    test("REG-API-035 - Retry registration after successful registration", async ({
      authApi,
    }) => {
      const requestData = createValidRegistrationData();

      const firstResponse = await authApi.registration(requestData);
      expect(firstResponse.status()).toBe(201);

      const retryResponse = await authApi.registration(requestData);

      await assertErrorResponse(retryResponse, 409, "EMAIL_ALREADY_REGISTERED");
    });

    // REG-API-036
    test.fixme("REG-API-036 - Verify password is hashed in Database", async () => {
      // Requires Database connection/helper.
      // Verify users.password_hash is not equal to plaintext password.
      // Verify password_hash is not null.
    });

    // REG-API-037
    test("REG-API-037 - Registration response does not expose password", async ({
      authApi,
    }) => {
      const requestData = createValidRegistrationData();

      const response = await authApi.registration(requestData);

      expect(response.status()).toBe(201);

      const responseText = JSON.stringify(await response.json());

      expect(responseText).not.toContain(requestData.password);
      expect(responseText.toLowerCase()).not.toContain("password_hash");
    });

    // REG-API-038
    test.fixme("REG-API-038 - Verify password is not written to application logs", async () => {
      // Requires access to application logs.
      // Search by test correlation ID/email.
      // Verify plaintext password is not present.
    });

    // REG-API-039
    test.fixme("REG-API-039 - Verify Default Categories ownership", async () => {
      // Requires Database/API verification helper.
      // Verify all 22 categories have owner_user_id = registered user ID.
    });

    // REG-API-040
    test.fixme("REG-API-040 - Verify transaction rollback when category provisioning fails", async () => {
      // Requires backend fault injection or test-only failure mechanism.
      // Expected: neither User nor partial Categories remain in Database.
    });

    // REG-API-041
    test.fixme("REG-API-041 - Reconcile User and Default Categories after registration", async () => {
      // Requires Database verification helper.
      // Expected: one User and exactly 22 active Default Categories.
    });

    // REG-API-042
    test("REG-API-042 - Registration is a public API", async ({ request }) => {
      const response = await request.post(
        `${environment.apiBaseUrl}${REGISTRATION_ENDPOINT}`,
        {
          data: createValidRegistrationData(),
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer invalid-token",
          },
        },
      );

      // Public API: invalid Authorization header must not make
      // registration require an authenticated session.
      expect(response.status()).toBe(201);
    });
  });

  test.describe("Request Format & Error Handling", () => {
    // REG-API-043
    test("REG-API-043 - Request body is invalid JSON", async ({ request }) => {
      const response = await request.post(
        `${environment.apiBaseUrl}${REGISTRATION_ENDPOINT}`,
        {
          data: '{"fullName": "Test", "email": ',
          headers: {
            "Content-Type": "application/json",
          },
        },
      );

      await assertErrorResponse(response, 400, "REQUEST_BODY_INVALID");
    });

    // REG-API-044
    test("REG-API-044 - Request body is empty", async ({ request }) => {
      const response = await request.post(
        `${environment.apiBaseUrl}${REGISTRATION_ENDPOINT}`,
        {
          data: "",
          headers: {
            "Content-Type": "application/json",
          },
        },
      );

      await assertErrorResponse(response, 400, "REQUEST_BODY_INVALID");
    });

    // REG-API-045
    test("REG-API-045 - Request without Content-Type header", async ({
      request,
    }) => {
      const response = await request.post(
        `${environment.apiBaseUrl}${REGISTRATION_ENDPOINT}`,
        {
          data: JSON.stringify(createValidRegistrationData()),
          headers: {
            Accept: "application/json",
          },
        },
      );

      // Contract says Content-Type is required, but does not define
      // the exact response status for this case.
      expect(response.status()).not.toBe(201);
    });

    // REG-API-046
    test("REG-API-046 - Request field has an invalid data type", async ({
      authApi,
    }) => {
      const response = await authApi.registration({
        ...createValidRegistrationData(),
        email: "12345",
      });

      expect(response.status()).toBe(400);
    });

    // REG-API-047
    test("REG-API-047 - Validation error follows RFC 9457 Problem Details", async ({
      authApi,
    }) => {
      const response = await authApi.registration({
        ...createValidRegistrationData(),
        email: "invalid-email",
      });

      const body = await assertErrorResponse(response, 400, "EMAIL_INVALID");

      expect(body.type).toBeTruthy();
      expect(body.title).toBeTruthy();
      expect(body.detail).toBeTruthy();
    });

    // REG-API-048
    test("REG-API-048 - Bean Validation error contains fieldErrors", async ({
      authApi,
    }) => {
      const { fullName, ...requestData } = createValidRegistrationData();

      const response = await authApi.registration(requestData);

      const body = await assertErrorResponse(
        response,
        400,
        "VALIDATION_FAILED",
      );

      expect(Array.isArray(body.fieldErrors)).toBe(true);
      expect(body.fieldErrors!.length).toBeGreaterThan(0);

      const fullNameError = body.fieldErrors!.find(
        (error) => error.field === "fullName",
      );

      expect(fullNameError).toBeTruthy();
      expect(fullNameError?.message).toBeTruthy();
    });

    // REG-API-049
    test.fixme("REG-API-049 - Registration handles system error without partial data", async () => {
      // Requires backend fault injection.
      // Expected:
      // - No false success response.
      // - No partially committed User or Categories.
      // - Error is logged safely without sensitive data.
    });
  });
});
