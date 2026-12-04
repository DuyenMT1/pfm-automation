import { randomUUID } from "node:crypto";
import type { ResetPasswordRequest } from "../../types/auth.types.js";

export const validNewPassword = "NewPassword1!";

export function createResetPasswordRequest(
  token: string,
  overrides: Partial<ResetPasswordRequest> = {},
): ResetPasswordRequest {
  return {
    token,
    newPassword: validNewPassword,
    confirmPassword: validNewPassword,
    ...overrides,
  };
}

export function createInvalidResetToken(): string {
  return `invalid-${randomUUID()}`;
}
