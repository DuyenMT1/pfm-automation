import { randomUUID } from "node:crypto";
import type { RegistrationRequest } from "../../types/auth.types.js";

export type RegistrationTestcase = {
  id: string;
  scenario: string;
  body: Record<string, unknown>;
  expectedStatus: number;
  expectedErrorCode?: string;
  expectedField?: string;
};

export function createValidRegistrationData(
  overides: Partial<RegistrationRequest> = {},
): RegistrationRequest {
  const uniqueId = randomUUID();
  return {
    fullName: "Automation Test User",
    email: `automation.${uniqueId}@examplate.com`,
    password: "Password1!",
    confirmPassword: "Password1!",
    ...overides,
  };
}

// Password hợp lệ có đúng 64 ký tự
const password64 = `Aa1!${"a".repeat(60)}`;

//Emal hợp lệ 254 ký tự
const email254 = `${"a".repeat(64)}@${"b".repeat(63)}.${"c".repeat(63)}.${"d".repeat(61)}`;

const validData = () => createValidRegistrationData();

export const registrationValidationCases: RegistrationTestcase[] = [
  {
    id: "REG-API-011",
    scenario: "Không truyền fullName",
    body: (() => {
      const { fullName, ...data } = validData();
      return data;
    })(),
    expectedStatus: 400,
    expectedErrorCode: "VALIDATION_FAILED",
    expectedField: "fullName",
  },
  {
    id: "REG-API-012",
    scenario: "fullName = null",
    body: { ...validData(), fullName: null },
    expectedStatus: 400,
    expectedErrorCode: "VALIDATION_FAILED",
    expectedField: "fullName",
  },
  {
    id: "REG-API-013",
    scenario: "fullName = empty string",
    body: { ...validData(), fullName: "" },
    expectedStatus: 400,
    expectedErrorCode: "VALIDATION_FAILED",
    expectedField: "fullName",
  },
  {
    id: "REG-API-014",
    scenario: "fullName chỉ chứa whitespace",
    body: { ...validData(), fullName: "     " },
    expectedStatus: 400,
    expectedErrorCode: "VALIDATION_FAILED",
    expectedField: "fullName",
  },
  {
    id: "REG-API-015",
    scenario: "fullName vượt quá 255 ký tự",
    body: { ...validData(), fullName: "A".repeat(256) },
    expectedStatus: 400,
    expectedErrorCode: "VALIDATION_FAILED",
    expectedField: "fullName",
  },
  {
    id: "REG-API-016",
    scenario: "Không truyền email",
    body: (() => {
      const { email, ...data } = validData();
      return data;
    })(),
    expectedStatus: 400,
    expectedErrorCode: "EMAIL_REQUIRED",
    expectedField: "email",
  },
  {
    id: "REG-API-017",
    scenario: "email = null",
    body: { ...validData(), email: null },
    expectedStatus: 400,
    expectedErrorCode: "EMAIL_REQUIRED",
    expectedField: "email",
  },
  {
    id: "REG-API-018",
    scenario: "Email sai định dạng",
    body: { ...validData(), email: "invalid-email" },
    expectedStatus: 400,
    expectedErrorCode: "EMAIL_INVALID",
    expectedField: "email",
  },
  {
    id: "REG-API-019",
    scenario: "Email vượt quá 254 ký tự",
    body: {
      ...validData(),
      email: `${"a".repeat(245)}@example.com`,
    },
    expectedStatus: 400,
    expectedErrorCode: "EMAIL_TOO_LONG",
    expectedField: "email",
  },
  {
    id: "REG-API-020",
    scenario: "Không truyền password",
    body: (() => {
      const { password, ...data } = validData();
      return data;
    })(),
    expectedStatus: 400,
    expectedErrorCode: "VALIDATION_FAILED",
    expectedField: "password",
  },
  {
    id: "REG-API-021",
    scenario: "password = null",
    body: { ...validData(), password: null },
    expectedStatus: 400,
    expectedErrorCode: "VALIDATION_FAILED",
    expectedField: "password",
  },
  {
    id: "REG-API-022",
    scenario: "Password ít hơn 8 ký tự",
    body: {
      ...validData(),
      password: "Aa1!123",
      confirmPassword: "Aa1!123",
    },
    expectedStatus: 400,
    expectedErrorCode: "VALIDATION_FAILED",
    expectedField: "password",
  },
  {
    id: "REG-API-023",
    scenario: "Password nhiều hơn 64 ký tự",
    body: {
      ...validData(),
      password: `Aa1!${"a".repeat(61)}`,
      confirmPassword: `Aa1!${"a".repeat(61)}`,
    },
    expectedStatus: 400,
    expectedErrorCode: "VALIDATION_FAILED",
    expectedField: "password",
  },
  {
    id: "REG-API-024",
    scenario: "Password không có chữ hoa",
    body: {
      ...validData(),
      password: "password1!",
      confirmPassword: "password1!",
    },
    expectedStatus: 400,
    expectedErrorCode: "VALIDATION_FAILED",
    expectedField: "password",
  },
  {
    id: "REG-API-025",
    scenario: "Password không có chữ thường",
    body: {
      ...validData(),
      password: "PASSWORD1!",
      confirmPassword: "PASSWORD1!",
    },
    expectedStatus: 400,
    expectedErrorCode: "VALIDATION_FAILED",
    expectedField: "password",
  },
  {
    id: "REG-API-026",
    scenario: "Password không có chữ số",
    body: {
      ...validData(),
      password: "Password!",
      confirmPassword: "Password!",
    },
    expectedStatus: 400,
    expectedErrorCode: "VALIDATION_FAILED",
    expectedField: "password",
  },
  {
    id: "REG-API-027",
    scenario: "Password không có ký tự đặc biệt",
    body: {
      ...validData(),
      password: "Password123",
      confirmPassword: "Password123",
    },
    expectedStatus: 400,
    expectedErrorCode: "VALIDATION_FAILED",
    expectedField: "password",
  },
  {
    id: "REG-API-028",
    scenario: "Không truyền confirmPassword",
    body: (() => {
      const { confirmPassword, ...data } = validData();
      return data;
    })(),
    expectedStatus: 400,
    expectedErrorCode: "VALIDATION_FAILED",
    expectedField: "confirmPassword",
  },
  {
    id: "REG-API-029",
    scenario: "confirmPassword = null",
    body: { ...validData(), confirmPassword: null },
    expectedStatus: 400,
    expectedErrorCode: "VALIDATION_FAILED",
    expectedField: "confirmPassword",
  },
  {
    id: "REG-API-030",
    scenario: "confirmPassword khác password",
    body: {
      ...validData(),
      confirmPassword: "DifferentPassword1!",
    },
    expectedStatus: 400,
    expectedErrorCode: "PASSWORD_CONFIRMATION_MISMATCH",
    expectedField: "confirmPassword",
  },
];

// Export boundary data để sử dụng trong Positive test cases.
export const registrationBoundaryData = {
  password64,
  email254,
};
