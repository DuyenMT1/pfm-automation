import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { AuthenticationApi } from "../../../api-clients/authentication/authentication.api.js";

const validPassword = "PfmTest@123";

test.describe("Authentication API - Registration", () => {
  test("AUTH-API-TC-001: registers a new user with valid information", async ({
    request,
  }) => {
    const authApi = new AuthenticationApi(request);
    const email = `qa+${randomUUID()}@example.com`;

    const response = await authApi.register({
      fullName: "PFM Automation User",
      email,
      password: validPassword,
      confirmPassword: validPassword,
    });

    expect(response.status()).toBe(201);

    const responseBody: unknown = await response.json();
    expect(responseBody).toMatchObject({
      message: "Registration successful.",
    });
    expect(responseBody).toHaveProperty("userId");
    expect(typeof (responseBody as { userId?: unknown }).userId).toBe(
      "string",
    );
  });
});
