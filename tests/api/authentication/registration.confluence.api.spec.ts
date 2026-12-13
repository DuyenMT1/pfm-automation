import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { AuthenticationApi } from "../../../api-clients/authentication/authentication.api.js";

const PASSWORD = "Password1!";
const makePayload = (overrides: Partial<{ fullName: string; email: string; password: string; confirmPassword: string }> = {}) => ({
  fullName: "PFM Automation User",
  email: `qa.${randomUUID()}@example.com`,
  password: PASSWORD,
  confirmPassword: PASSWORD,
  ...overrides,
});

async function expectApiError(response: { status(): number; json(): Promise<any> }, status: number, code?: string) {
  expect(response.status()).toBe(status);
  if (code) expect((await response.json()).errorCode).toBe(code);
}

test.describe("Authentication API – Registration (Confluence AUTH-API-TC-001..016)", () => {
  test.skip(process.env.RUN_AUTH_API !== "true", "Set RUN_AUTH_API=true after the API environment is ready.");
  test("AUTH-API-TC-001 – Registration success", async ({ request }) => {
    const api = new AuthenticationApi(request);
    const payload = makePayload();
    const response = await api.register(payload);
    expect(response.status()).toBe(201);
    const body = await response.json();
    expect(body.userId).toBeTruthy();
    expect(body.message).toBe("Registration successful.");
    expect(JSON.stringify(body)).not.toContain(payload.password);
    expect(JSON.stringify(body).toLowerCase()).not.toContain("password_hash");
  });

  const invalidCases = [
    ["002", "Missing fullName", () => { const { fullName, ...rest } = makePayload(); return rest; }, "VALIDATION_FAILED"],
    ["003", "Missing email", () => { const { email, ...rest } = makePayload(); return rest; }, "EMAIL_REQUIRED"],
    ["004", "Missing password", () => { const { password, ...rest } = makePayload(); return rest; }, "VALIDATION_FAILED"],
    ["005", "Missing confirmPassword", () => { const { confirmPassword, ...rest } = makePayload(); return rest; }, "VALIDATION_FAILED"],
    ["006", "Invalid Email format", () => makePayload({ email: "abc@" }), "EMAIL_INVALID"],
    ["007", "Email exceeds 254 characters", () => makePayload({ email: `${"a".repeat(243)}@example.com` }), "EMAIL_TOO_LONG"],
    ["009", "Password missing uppercase", () => makePayload({ password: "password1!", confirmPassword: "password1!" }), "VALIDATION_FAILED"],
    ["010", "Password below 8 characters", () => makePayload({ password: "Aa1!123", confirmPassword: "Aa1!123" }), "VALIDATION_FAILED"],
    ["011", "Password exceeds 64 characters", () => makePayload({ password: `Aa1!${"a".repeat(61)}`, confirmPassword: `Aa1!${"a".repeat(61)}` }), "VALIDATION_FAILED"],
    ["012", "Password confirmation mismatch", () => makePayload({ confirmPassword: "DifferentPassword1!" }), "PASSWORD_CONFIRMATION_MISMATCH"],
  ] as const;

  for (const [id, scenario, payloadFactory, errorCode] of invalidCases) {
    test(`AUTH-API-TC-${id} – ${scenario}`, async ({ request }) => {
      const api = new AuthenticationApi(request);
      const response = await api.register(payloadFactory() as Parameters<AuthenticationApi["register"]>[0]);
      await expectApiError(response, 400, errorCode);
    });
  }

  test("AUTH-API-TC-008 – Full Name exceeds 255 characters", async ({ request }) => {
    // AUTH-OPEN-001: the API rejects 256 characters at request validation (verified on SIT 2026-12-07),
    // so this case runs. The VARCHAR(150) storage risk is covered by AUTH-API-TC-041 (exactly 255).
    const api = new AuthenticationApi(request);
    await expectApiError(await api.register(makePayload({ fullName: "A".repeat(256) })), 400, "VALIDATION_FAILED");
  });

  test("AUTH-API-TC-041 – Full Name of exactly 255 characters is accepted", async ({ request }) => {
    // AUTH-OPEN-001: URD/API allow 255 characters but users.full_name is VARCHAR(150).
    // A 5xx here (or a truncated name) means the DB column cannot hold the documented maximum.
    const api = new AuthenticationApi(request);
    const fullName = "A".repeat(255);
    const response = await api.register(makePayload({ fullName }));
    expect(response.status(), await response.text()).toBe(201);
    const body = await response.json();
    expect(body.userId).toBeTruthy();
    if (body.fullName !== undefined) expect(body.fullName).toBe(fullName);
  });

  test("AUTH-API-TC-013 – Duplicate Email", async ({ request }) => {
    const api = new AuthenticationApi(request);
    const existing = makePayload();
    expect((await api.register(existing)).status(), "precondition: register the existing user").toBe(201);
    await expectApiError(await api.register(makePayload({ email: existing.email })), 409, "EMAIL_ALREADY_REGISTERED");
  });

  test("AUTH-API-TC-014 – Email is trimmed on registration", async ({ request }) => {
    const api = new AuthenticationApi(request);
    const email = `trim.${randomUUID()}@example.com`;
    expect((await api.register(makePayload({ email: ` ${email} ` }))).status()).toBe(201);
  });

  test("AUTH-API-TC-015 – Case-insensitive duplicate Email", async ({ request }) => {
    const api = new AuthenticationApi(request);
    const payload = makePayload();
    expect((await api.register(payload)).status()).toBe(201);
    await expectApiError(await api.register({ ...payload, email: payload.email.toUpperCase() }), 409, "EMAIL_ALREADY_REGISTERED");
  });

  test("AUTH-API-TC-016 – Malformed JSON body", async ({ request }) => {
    const api = new AuthenticationApi(request);
    const response = await request.post(`${api.baseUrl}/auth/registrations`, {
      data: '{"fullName":"PFM","email":',
      headers: { "Content-Type": "application/json", Accept: "application/json" },
    });
    await expectApiError(response, 400, "REQUEST_BODY_INVALID");
  });

  // ---- Added in Confluence v0.2 (gap analysis against URD-PFM-001 v14 / API Contract v16) ----

  for (const [label, fullName] of [["empty", ""], ["whitespace-only", "   "]] as const) {
    test(`AUTH-API-TC-042 – ${label} fullName is rejected`, async ({ request }) => {
      const api = new AuthenticationApi(request);
      await expectApiError(await api.register(makePayload({ fullName })), 400, "VALIDATION_FAILED");
    });
  }

  test("AUTH-API-TC-043 – Email of exactly 254 characters is accepted", async ({ request }) => {
    const api = new AuthenticationApi(request);
    const email = `${randomUUID().replaceAll("-", "")}${"a".repeat(210)}@example.com`;
    expect(email).toHaveLength(254);
    const response = await api.register(makePayload({ email }));
    expect(response.status(), await response.text()).toBe(201);
  });

  for (const [label, password] of [["8", "Aa1!aaaa"], ["64", `Aa1!${"a".repeat(60)}`]] as const) {
    test(`AUTH-API-TC-044 – Password of exactly ${label} characters is accepted`, async ({ request }) => {
      const api = new AuthenticationApi(request);
      const response = await api.register(makePayload({ password, confirmPassword: password }));
      expect(response.status(), await response.text()).toBe(201);
    });
  }

  for (const [rule, password] of [["lowercase", "PASSWORD1!"], ["digit", "Password!!"], ["special character", "Password12"]] as const) {
    test(`AUTH-API-TC-045 – Password missing ${rule} is rejected`, async ({ request }) => {
      const api = new AuthenticationApi(request);
      await expectApiError(await api.register(makePayload({ password, confirmPassword: password })), 400, "VALIDATION_FAILED");
    });
  }

  test("AUTH-API-TC-046 – VALIDATION_FAILED uses the problem-details shape with fieldErrors", async ({ request }) => {
    const api = new AuthenticationApi(request);
    const response = await api.register(makePayload({ fullName: "", password: "weak", confirmPassword: "weak" }));
    expect(response.status()).toBe(400);
    const body = await response.json();
    expect(body).toMatchObject({ status: 400, errorCode: "VALIDATION_FAILED" });
    expect(typeof body.title).toBe("string");
    expect(typeof body.detail).toBe("string");
    expect(Array.isArray(body.fieldErrors), "fieldErrors array").toBe(true);
    expect(body.fieldErrors.length).toBeGreaterThan(0);
  });
});
