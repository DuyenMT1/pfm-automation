import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { AccountApi } from "../../../api-clients/account/account.api.js";
import {
  SKIP_REASON,
  accountState,
  adjust,
  adjustmentsOf,
  createAccount,
  expectFieldError,
  expectProblem,
  getDetail,
  newSession,
  readOnlyDeletedAccount,
  softDelete,
} from "../../../fixtures/account.fixture.js";
import { digitsOfLength, stringOfLength, uniqueAccountNumber, uniqueBankName } from "../../../test-data/account/account.data.js";

function updatePayload() {
  return { accountName: `QA Sửa ${randomUUID().slice(0, 6)}`, bankName: uniqueBankName("QA Bank Edit"), accountNumber: uniqueAccountNumber() };
}

// Confluence: Account – API Testcase Suite (1/2), section 4.4 (ACC-03 / KAN-15).
test.describe("Account API – Update account (Confluence ACC-API-TC-046..061)", () => {
  test.skip(process.env.RUN_ACCOUNT_API !== "true", SKIP_REASON.api);

  test("ACC-API-TC-046 – Update identity fields without touching balance or history", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    await adjust(api, token, a1.accountId, 14_000_000);
    const before = await accountState(api, token, a1.accountId);
    const payload = updatePayload();
    const response = await api.updateAccount(token, a1.accountId, payload);
    expect(response.status(), await response.text()).toBe(200);
    expect(await response.json()).toMatchObject({ accountId: a1.accountId, ...payload });
    const after = await accountState(api, token, a1.accountId);
    expect(after.detail).toMatchObject({ bankName: payload.bankName, accountNumber: payload.accountNumber });
    expect(after.balance).toBe(before.balance);
    expect(after.adjustmentCount).toBe(before.adjustmentCount);
    expect(after.detail).toMatchObject({ status: before.detail.status, createdAt: before.detail.createdAt, currentBalance: before.detail.currentBalance });
    if (before.detail.initialBalance !== undefined) expect(after.detail.initialBalance).toBe(before.detail.initialBalance);
  });

  test("ACC-API-TC-047 – Trims fields and keeps leading zeros", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const bank = uniqueBankName("Bank mới");
    const response = await api.updateAccount(token, a1.accountId, { accountName: "  Tên mới  ", bankName: `  ${bank} `, accountNumber: " 000999 " });
    expect(response.status(), await response.text()).toBe(200);
    expect(await response.json()).toMatchObject({ accountName: "Tên mới", bankName: bank, accountNumber: "000999" });
    expect(await getDetail(api, token, a1.accountId)).toMatchObject({ bankName: bank, accountNumber: "000999" });
  });

  for (const [id, field] of [["048", "accountName"], ["049", "bankName"]] as const) {
    test(`ACC-API-TC-${id} – ${field} missing, empty or whitespace only`, async ({ request }) => {
      const api = new AccountApi(request);
      const { token } = await newSession(request);
      const a1 = await createAccount(api, token);
      const before = await getDetail(api, token, a1.accountId);
      const { [field]: _omitted, ...without } = updatePayload();
      await expectFieldError(await api.updateAccount(token, a1.accountId, without), field);
      for (const value of ["", "   "]) {
        await expectFieldError(await api.updateAccount(token, a1.accountId, { ...updatePayload(), [field]: value }), field);
      }
      expect(await getDetail(api, token, a1.accountId)).toEqual(before);
    });
  }

  test("ACC-API-TC-050 – Length boundaries on update", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const boundary = { accountName: stringOfLength(100), bankName: stringOfLength(100), accountNumber: digitsOfLength(50) };
    const ok = await api.updateAccount(token, a1.accountId, boundary);
    expect(ok.status(), await ok.text()).toBe(200);
    expect(await ok.json()).toMatchObject(boundary);
    const saved = await getDetail(api, token, a1.accountId);
    for (const [field, value] of [["accountName", stringOfLength(101)], ["bankName", stringOfLength(101)], ["accountNumber", digitsOfLength(51)]] as const) {
      await expectFieldError(await api.updateAccount(token, a1.accountId, { ...boundary, [field]: value }), field);
    }
    expect(await getDetail(api, token, a1.accountId)).toEqual(saved);
  });

  test("ACC-API-TC-051 – accountNumber may be omitted or null on update (ACC-OPEN-004)", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const { accountNumber: _omitted, ...withoutNumber } = updatePayload();
    const omitted = await api.updateAccount(token, a1.accountId, withoutNumber);
    expect(omitted.status(), await omitted.text()).toBe(200);
    expect((await omitted.json()).accountNumber).toBeNull();
    const explicitNull = await api.updateAccount(token, a1.accountId, { ...updatePayload(), accountNumber: null });
    expect(explicitNull.status(), await explicitNull.text()).toBe(200);
    expect((await getDetail(api, token, a1.accountId)).accountNumber).toBeNull();
  });

  test("ACC-API-TC-052 – Duplicate Bank Name + Account Number of another account", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const a2 = await createAccount(api, token);
    const before = await getDetail(api, token, a2.accountId);
    await expectProblem(await api.updateAccount(token, a2.accountId, { accountName: a2.accountName, bankName: a1.bankName, accountNumber: a1.accountNumber }), 409, "ACCOUNT_ALREADY_EXISTS");
    expect(await getDetail(api, token, a2.accountId)).toEqual(before);
  });

  test("ACC-API-TC-053 – Duplicate check on update ignores case and spaces", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const a2 = await createAccount(api, token);
    const response = await api.updateAccount(token, a2.accountId, { accountName: a2.accountName, bankName: `  ${a1.bankName.toUpperCase()}  `, accountNumber: a1.accountNumber });
    await expectProblem(response, 409, "ACCOUNT_ALREADY_EXISTS");
  });

  test("ACC-API-TC-054 – Keeping its own Bank Name + Account Number is not a duplicate", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const rename = await api.updateAccount(token, a1.accountId, { accountName: "QA Đổi tên", bankName: a1.bankName, accountNumber: a1.accountNumber });
    expect(rename.status(), await rename.text()).toBe(200);
    const upper = await api.updateAccount(token, a1.accountId, { accountName: "QA Đổi tên", bankName: a1.bankName.toUpperCase(), accountNumber: a1.accountNumber });
    expect(upper.status(), await upper.text()).toBe(200);
  });

  test("ACC-API-TC-055 – Duplicate of a DELETED account of the same user (ACC-OPEN-009)", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const d1 = await createAccount(api, token);
    await softDelete(api, token, d1.accountId);
    const a1 = await createAccount(api, token);
    // Assumption pending BA: the uniqueness rule covers every status.
    await expectProblem(await api.updateAccount(token, a1.accountId, { accountName: a1.accountName, bankName: d1.bankName, accountNumber: d1.accountNumber }), 409, "ACCOUNT_ALREADY_EXISTS");
  });

  test("ACC-API-TC-056 – Updating a DELETED account is rejected (ACC-OPEN-002)", async ({ request }) => {
    const api = new AccountApi(request);
    const { session, accountId } = await readOnlyDeletedAccount(api, request);
    const before = await getDetail(api, session.token, accountId);
    // BA (06/12): editing DELETED must fail; proposed code 409 ACCOUNT_NOT_ACTIVE, confirmed again on 07/12.
    await expectProblem(await api.updateAccount(session.token, accountId, updatePayload()), 409, "ACCOUNT_NOT_ACTIVE");
    expect(await getDetail(api, session.token, accountId)).toEqual(before);
  });

  test("ACC-API-TC-057 – Update another user's account", async ({ request }) => {
    const api = new AccountApi(request);
    const u1 = await newSession(request);
    const u2 = await newSession(request);
    const b1 = await createAccount(api, u2.token);
    const before = await getDetail(api, u2.token, b1.accountId);
    await expectProblem(await api.updateAccount(u1.token, b1.accountId, updatePayload()), 404, "ACCOUNT_NOT_FOUND");
    expect(await getDetail(api, u2.token, b1.accountId)).toEqual(before);
  });

  test("ACC-API-TC-058 – Unknown or malformed accountId", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    await expectProblem(await api.updateAccount(token, randomUUID(), updatePayload()), 404, "ACCOUNT_NOT_FOUND");
    await expectProblem(await api.updateAccount(token, "abc", updatePayload()), 400, "VALIDATION_FAILED");
  });

  test("ACC-API-TC-059 – Balance and status cannot be changed through PUT", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const before = await accountState(api, token, a1.accountId);
    const response = await api.updateAccount(token, a1.accountId, { ...updatePayload(), currentBalance: 1, initialBalance: 1, status: "DELETED" });
    expect([200, 400], await response.text()).toContain(response.status());
    const after = await accountState(api, token, a1.accountId);
    expect(after.balance).toBe(before.balance);
    expect(after.detail.status).toBe("ACTIVE");
    if (before.detail.initialBalance !== undefined) expect(after.detail.initialBalance).toBe(before.detail.initialBalance);
  });

  test("ACC-API-TC-060 – Malformed JSON on update", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const before = await getDetail(api, token, a1.accountId);
    await expectProblem(await api.updateAccount(token, a1.accountId, '{"accountName":'), 400, "REQUEST_BODY_INVALID");
    expect(await getDetail(api, token, a1.accountId)).toEqual(before);
  });

  test("ACC-API-TC-061 – Update without token", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const before = await getDetail(api, token, a1.accountId);
    await expectProblem(await api.updateAccount(undefined, a1.accountId, updatePayload()), 401, "UNAUTHENTICATED");
    expect(await getDetail(api, token, a1.accountId)).toEqual(before);
    expect((await adjustmentsOf(api, token, a1.accountId)).items).toHaveLength(0);
  });
});
