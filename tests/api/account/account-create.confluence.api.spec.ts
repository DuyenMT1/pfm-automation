import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { AccountApi } from "../../../api-clients/account/account.api.js";
import { AuthenticationApi } from "../../../api-clients/authentication/authentication.api.js";
import {
  SKIP_REASON,
  countAccounts,
  createAccount,
  expectFieldError,
  expectProblem,
  getDetail,
  listAll,
  newSession,
} from "../../../fixtures/account.fixture.js";
import {
  MONEY,
  UUID_PATTERN,
  accountPayload,
  digitsOfLength,
  jsonWithRawNumber,
  rawJsonHasNumber,
  stringOfLength,
  uniqueBankName,
} from "../../../test-data/account/account.data.js";

// Confluence: Account – API Testcase Suite (1/2), section 4.1 (ACC-01 / KAN-13).
test.describe("Account API – Create account (Confluence ACC-API-TC-001..029)", () => {
  test.skip(process.env.RUN_ACCOUNT_API !== "true", SKIP_REASON.api);

  test("ACC-API-TC-001 – Create account successfully", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const payload = accountPayload();
    const response = await api.createAccount(token, payload);
    expect(response.status(), await response.text()).toBe(201);
    const body = await response.json();
    expect(body.accountId).toMatch(UUID_PATTERN);
    expect(body).toMatchObject({ ...payload, currentBalance: payload.initialBalance, currency: "VND", status: "ACTIVE" });
    expect(await getDetail(api, token, body.accountId)).toMatchObject({
      accountId: body.accountId,
      bankName: payload.bankName,
      accountNumber: payload.accountNumber,
      currentBalance: payload.initialBalance,
      currency: "VND",
      status: "ACTIVE",
    });
  });

  test("ACC-API-TC-002 – Missing accountName", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const { accountName: _omitted, ...payload } = accountPayload();
    await expectFieldError(await api.createAccount(token, payload), "accountName");
    expect(await countAccounts(api, token)).toBe(0);
  });

  test("ACC-API-TC-003 – accountName empty or whitespace only", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    for (const accountName of ["", "   "]) {
      await expectFieldError(await api.createAccount(token, accountPayload({ accountName })), "accountName");
    }
    expect(await countAccounts(api, token)).toBe(0);
  });

  test("ACC-API-TC-004 – accountName 100 characters accepted, 101 rejected", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const name100 = stringOfLength(100);
    const ok = await api.createAccount(token, accountPayload({ accountName: name100 }));
    expect(ok.status(), await ok.text()).toBe(201);
    expect((await ok.json()).accountName).toBe(name100);
    await expectFieldError(await api.createAccount(token, accountPayload({ accountName: stringOfLength(101) })), "accountName");
    expect(await countAccounts(api, token)).toBe(1);
  });

  test("ACC-API-TC-005 – accountName is trimmed", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const account = await createAccount(api, token, { accountName: "  QA Lương  " });
    expect(account.accountName).toBe("QA Lương");
    expect((await listAll(api, token)).items[0]?.accountName).toBe("QA Lương");
  });

  test("ACC-API-TC-006 – Same accountName allowed within one user", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const second = await api.createAccount(token, accountPayload({ accountName: a1.accountName }));
    expect(second.status(), await second.text()).toBe(201);
    expect((await listAll(api, token)).items.filter((item) => item.accountName === a1.accountName)).toHaveLength(2);
  });

  test("ACC-API-TC-007 – bankName missing, empty or whitespace only", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const { bankName: _omitted, ...withoutBank } = accountPayload();
    await expectFieldError(await api.createAccount(token, withoutBank), "bankName");
    for (const bankName of ["", "   "]) {
      await expectFieldError(await api.createAccount(token, accountPayload({ bankName })), "bankName");
    }
    expect(await countAccounts(api, token)).toBe(0);
  });

  test("ACC-API-TC-008 – bankName 100 characters accepted, 101 rejected", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const bank100 = stringOfLength(100);
    const ok = await api.createAccount(token, accountPayload({ bankName: bank100 }));
    expect(ok.status(), await ok.text()).toBe(201);
    expect((await ok.json()).bankName).toBe(bank100);
    await expectFieldError(await api.createAccount(token, accountPayload({ bankName: stringOfLength(101) })), "bankName");
  });

  test("ACC-API-TC-009 – bankName is trimmed", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const bankName = uniqueBankName();
    expect((await createAccount(api, token, { bankName: `  ${bankName}  ` })).bankName).toBe(bankName);
  });

  test("ACC-API-TC-010 – accountNumber missing, null, empty or whitespace (ACC-OPEN-002)", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const { accountNumber: _omitted, ...withoutNumber } = accountPayload();
    await expectFieldError(await api.createAccount(token, withoutNumber), "accountNumber");
    for (const accountNumber of [null, "", "   "]) {
      await expectFieldError(await api.createAccount(token, accountPayload({ accountNumber })), "accountNumber");
    }
    expect(await countAccounts(api, token)).toBe(0);
  });

  test("ACC-API-TC-011 – accountNumber 50 characters accepted, 51 rejected", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const number50 = digitsOfLength(50);
    const ok = await api.createAccount(token, accountPayload({ accountNumber: number50 }));
    expect(ok.status(), await ok.text()).toBe(201);
    expect((await ok.json()).accountNumber).toBe(number50);
    await expectFieldError(await api.createAccount(token, accountPayload({ accountNumber: digitsOfLength(51) })), "accountNumber");
  });

  test("ACC-API-TC-012 – accountNumber keeps leading zeros and is trimmed", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const account = await createAccount(api, token, { accountNumber: "  000123456789  " });
    expect(account.accountNumber).toBe("000123456789");
    expect((await getDetail(api, token, account.accountId)).accountNumber).toBe("000123456789");
  });

  test("ACC-API-TC-013 – accountNumber sent as JSON number (ACC-OPEN-010)", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    await expectProblem(await api.createAccount(token, { ...accountPayload(), accountNumber: 123456 }), 400, ["REQUEST_BODY_INVALID", "VALIDATION_FAILED"]);
    expect(await countAccounts(api, token)).toBe(0);
  });

  test("ACC-API-TC-014 – initialBalance missing or null", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const { initialBalance: _omitted, ...withoutBalance } = accountPayload();
    await expectFieldError(await api.createAccount(token, withoutBalance), "initialBalance");
    await expectFieldError(await api.createAccount(token, { ...accountPayload(), initialBalance: null }), "initialBalance");
    expect(await countAccounts(api, token)).toBe(0);
  });

  test("ACC-API-TC-015 – Negative initialBalance", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    await expectFieldError(await api.createAccount(token, accountPayload({ initialBalance: -1 })), "initialBalance");
    expect(await countAccounts(api, token)).toBe(0);
  });

  test("ACC-API-TC-016 – initialBalance 0 accepted", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const account = await createAccount(api, token, { initialBalance: 0 });
    expect(account.initialBalance).toBe(0);
    expect(account.currentBalance).toBe(0);
  });

  test("ACC-API-TC-017 – Non-integer initialBalance", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    for (const initialBalance of [1000.5, 0.1]) {
      await expectFieldError(await api.createAccount(token, accountPayload({ initialBalance })), "initialBalance");
    }
    expect(await countAccounts(api, token)).toBe(0);
  });

  test("ACC-API-TC-018 – initialBalance 19 digits accepted, 20 rejected (ACC-OPEN-003)", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    for (const digits of [MONEY.nineteenDigits, MONEY.nineteenDigitsMax]) {
      const response = await api.createAccount(token, jsonWithRawNumber({ ...accountPayload() }, "initialBalance", digits));
      const raw = await response.text();
      expect(response.status(), raw).toBe(201);
      expect(rawJsonHasNumber(raw, "initialBalance", digits), `initialBalance exact in ${raw}`).toBe(true);
      expect(rawJsonHasNumber(raw, "currentBalance", digits), `currentBalance exact in ${raw}`).toBe(true);
    }
    const tooLong = await api.createAccount(token, jsonWithRawNumber({ ...accountPayload() }, "initialBalance", MONEY.twentyDigits));
    await expectFieldError(tooLong, "initialBalance");
  });

  test("ACC-API-TC-019 – initialBalance sent as string", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    await expectProblem(await api.createAccount(token, { ...accountPayload(), initialBalance: "15000000" }), 400, ["REQUEST_BODY_INVALID", "VALIDATION_FAILED"]);
    expect(await countAccounts(api, token)).toBe(0);
  });

  test("ACC-API-TC-020 – Duplicate Bank Name + Account Number for the same user", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const duplicate = await api.createAccount(token, accountPayload({ bankName: a1.bankName, accountNumber: a1.accountNumber }));
    await expectProblem(duplicate, 409, "ACCOUNT_ALREADY_EXISTS");
    expect(await countAccounts(api, token)).toBe(1);
  });

  test("ACC-API-TC-021 – Bank Name duplicate check ignores case and surrounding spaces", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const duplicate = await api.createAccount(token, accountPayload({ bankName: `  ${a1.bankName.toUpperCase()} `, accountNumber: a1.accountNumber }));
    await expectProblem(duplicate, 409, "ACCOUNT_ALREADY_EXISTS");
  });

  test("ACC-API-TC-022 – Account Number matched exactly after trim, leading zero significant", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token, { accountNumber: "0123456789" });
    await expectProblem(await api.createAccount(token, accountPayload({ bankName: a1.bankName, accountNumber: " 0123456789 " })), 409, "ACCOUNT_ALREADY_EXISTS");
    const withoutZero = await api.createAccount(token, accountPayload({ bankName: a1.bankName, accountNumber: "123456789" }));
    expect(withoutZero.status(), await withoutZero.text()).toBe(201);
  });

  test("ACC-API-TC-023 – Same Account Number at a different bank", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const response = await api.createAccount(token, accountPayload({ accountNumber: a1.accountNumber }));
    expect(response.status(), await response.text()).toBe(201);
  });

  test("ACC-API-TC-024 – Another user may reuse the same Bank Name + Account Number", async ({ request }) => {
    const api = new AccountApi(request);
    const u1 = await newSession(request);
    const u2 = await newSession(request);
    const a1 = await createAccount(api, u1.token);
    const response = await api.createAccount(u2.token, accountPayload({ bankName: a1.bankName, accountNumber: a1.accountNumber }));
    expect(response.status(), await response.text()).toBe(201);
    expect((await listAll(api, u2.token)).items.map((item) => item.accountId)).toContain((await response.json()).accountId);
    expect(await getDetail(api, u1.token, a1.accountId)).toMatchObject({ bankName: a1.bankName, accountNumber: a1.accountNumber, status: "ACTIVE" });
  });

  test("ACC-API-TC-025 – Client-controlled fields are ignored (mass assignment)", async ({ request }) => {
    const api = new AccountApi(request);
    const u1 = await newSession(request);
    const u2 = await newSession(request);
    const payload = accountPayload();
    const forcedId = randomUUID();
    const response = await api.createAccount(u1.token, {
      ...payload,
      status: "DELETED",
      currentBalance: 999,
      currency: "USD",
      accountId: forcedId,
      ownerUserId: randomUUID(),
    });
    // BE may also reject unknown fields with 400; both satisfy the case.
    if (response.status() === 400) return;
    expect(response.status(), await response.text()).toBe(201);
    const body = await response.json();
    expect(body).toMatchObject({ status: "ACTIVE", currentBalance: payload.initialBalance, currency: "VND" });
    expect(body.accountId).not.toBe(forcedId);
    expect((await listAll(api, u2.token)).items).toHaveLength(0);
  });

  test("ACC-API-TC-026 – Malformed JSON or empty body", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    await expectProblem(await api.createAccount(token, '{"accountName":'), 400, "REQUEST_BODY_INVALID");
    await expectProblem(await api.createAccountWithoutBody(token), 400, "REQUEST_BODY_INVALID");
    expect(await countAccounts(api, token)).toBe(0);
  });

  test("ACC-API-TC-027 – Create without, with invalid or with revoked token", async ({ request }) => {
    const api = new AccountApi(request);
    const session = await newSession(request);
    await expectProblem(await api.createAccount(undefined, accountPayload()), 401, "UNAUTHENTICATED");
    await expectProblem(await api.createAccount("invalid-token", accountPayload()), 401, "UNAUTHENTICATED");
    const revoked = await newSession(request);
    expect((await new AuthenticationApi(request).logout(revoked.token)).status(), "precondition: logout").toBe(204);
    await expectProblem(await api.createAccount(revoked.token, accountPayload()), 401, "UNAUTHENTICATED");
    expect(await countAccounts(api, session.token)).toBe(0);
  });

  test("ACC-API-TC-028 – Two identical create requests sent concurrently", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const payload = accountPayload();
    const responses = await Promise.all([api.createAccount(token, payload), api.createAccount(token, payload)]);
    expect(responses.map((response) => response.status()).sort()).toEqual([201, 409]);
    const conflict = responses.find((response) => response.status() === 409)!;
    await expectProblem(conflict, 409, "ACCOUNT_ALREADY_EXISTS");
    expect(await countAccounts(api, token)).toBe(1);
  });

  test("ACC-API-TC-029 – VALIDATION_FAILED returns problem details with several fieldErrors", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const { accountName: _omitted, ...payload } = accountPayload({ initialBalance: -1 });
    const body = await expectProblem(await api.createAccount(token, payload), 400, "VALIDATION_FAILED");
    expect(body).toMatchObject({ status: 400 });
    expect(body.type).toBeTruthy();
    expect(body.title).toBeTruthy();
    expect(body.detail).toBeTruthy();
    expect(body.fieldErrors?.map((error) => error.field)).toEqual(expect.arrayContaining(["accountName", "initialBalance"]));
  });
});
