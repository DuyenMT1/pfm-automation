import { test, expect } from "../../../fixtures/api.fixture.js";
import {
  createInvalidResetToken,
  createResetPasswordRequest,
  validNewPassword,
} from "../../../test-data/auth/reset-password.data.js";

type ProblemDetails = {
  status?: number;
  errorCode?: string;
  fieldErrors?: unknown[];
};

const successToken = process.env.AUTH_RESET_TOKEN_SUCCESS;
const mismatchToken = process.env.AUTH_RESET_TOKEN_MISMATCH;
const expiredToken = process.env.AUTH_RESET_EXPIRED_TOKEN;

test.describe("Reset Password API", () => {
  // RESET-API-001
  test("RESET-API-001 - Reset password with a valid token", async ({ authApi }) => {
    test.skip(!successToken, "Set AUTH_RESET_TOKEN_SUCCESS from a dedicated valid test fixture.");

    const response = await authApi.resetPassword(
      createResetPasswordRequest(successToken as string),
    );
    expect(response.status()).toBe(200);

    const body = await response.json();
    expect(body).toEqual({ message: "Mật khẩu đã được đặt lại thành công" });
  });

  // RESET-API-002
  test("RESET-API-002 - Missing token is rejected", async ({ authApi }) => {
    const response = await authApi.resetPassword({
      newPassword: validNewPassword,
      confirmPassword: validNewPassword,
    });
    expect(response.status()).toBe(400);

    const body = (await response.json()) as ProblemDetails;
    expect(body.status).toBe(400);
    expect(body.errorCode).toBe("VALIDATION_FAILED");
    expect(Array.isArray(body.fieldErrors)).toBe(true);
  });

  // RESET-API-003
  test("RESET-API-003 - Missing newPassword is rejected", async ({ authApi }) => {
    const response = await authApi.resetPassword({
      token: createInvalidResetToken(),
      confirmPassword: validNewPassword,
    });
    expect(response.status()).toBe(400);

    const body = (await response.json()) as ProblemDetails;
    expect(body.status).toBe(400);
    expect(body.errorCode).toBe("VALIDATION_FAILED");
    expect(Array.isArray(body.fieldErrors)).toBe(true);
  });

  // RESET-API-004
  test("RESET-API-004 - Missing confirmPassword is rejected", async ({ authApi }) => {
    const response = await authApi.resetPassword({
      token: createInvalidResetToken(),
      newPassword: validNewPassword,
    });
    expect(response.status()).toBe(400);

    const body = (await response.json()) as ProblemDetails;
    expect(body.status).toBe(400);
    expect(body.errorCode).toBe("VALIDATION_FAILED");
    expect(Array.isArray(body.fieldErrors)).toBe(true);
  });

  // RESET-API-005
  test("RESET-API-005 - Invalid reset token is rejected", async ({ authApi }) => {
    const response = await authApi.resetPassword(
      createResetPasswordRequest(createInvalidResetToken()),
    );
    expect(response.status()).toBe(400);

    const body = (await response.json()) as ProblemDetails;
    expect(body.status).toBe(400);
    expect(body.errorCode).toBe("PASSWORD_RESET_LINK_INVALID");
  });

  // RESET-API-006
  test("RESET-API-006 - Expired reset token is rejected", async ({ authApi }) => {
    test.skip(!expiredToken, "Set AUTH_RESET_EXPIRED_TOKEN from an expired test fixture.");

    const response = await authApi.resetPassword(
      createResetPasswordRequest(expiredToken as string),
    );
    expect(response.status()).toBe(400);

    const body = (await response.json()) as ProblemDetails;
    expect(body.status).toBe(400);
    expect(body.errorCode).toBe("PASSWORD_RESET_LINK_INVALID");
  });

  // RESET-API-007
  test("RESET-API-007 - Passwords do not match", async ({ authApi }) => {
    test.skip(!mismatchToken, "Set AUTH_RESET_TOKEN_MISMATCH from a dedicated valid test fixture.");

    const response = await authApi.resetPassword(
      createResetPasswordRequest(mismatchToken as string, {
        confirmPassword: "DifferentPassword1!",
      }),
    );
    expect(response.status()).toBe(400);

    const body = (await response.json()) as ProblemDetails;
    expect(body.status).toBe(400);
    expect(body.errorCode).toBe("VALIDATION_FAILED");
    expect(Array.isArray(body.fieldErrors)).toBe(true);
  });
});
