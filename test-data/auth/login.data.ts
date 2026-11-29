import { randomUUID } from "node:crypto";
import type { LoginRequest } from "../../types/auth.types.js";

export function createUnknownLoginData(): LoginRequest {
  return {
    email: `unknown.${randomUUID()}@example.com`,
    password: "Password1!",
  };
}

export const invalidLoginData = {
  wrongEmail: {
    email: "unknown@example.com",
    password: "Password123!",
  },
  wrongPassword: {
    email: "valid-user@example.com",
    password: "WrongPassword123!",
  },
  emptyEmail: {
    email: "",
    password: "Password123!",
  },
  emptyPassword: {
    email: "valid-user@example.com",
    password: "",
  },
};
