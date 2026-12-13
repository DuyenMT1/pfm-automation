import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { AccountApi } from "../../../api-clients/account/account.api.js";
import {
  SKIP_REASON,
  accountState,
  addTransaction,
  adjust,
  balanceOf,
  categories,
  createAccount,
  expectProblem,
  getDetail,
  listAll,
  newSession,
  softDelete,
  transactionsOf,
} from "../../../fixtures/account.fixture.js";
import { accountPayload, vnDate } from "../../../test-data/account/account.data.js";

// Confluence: Account – API Testcase Suite (2/2), section 4.9 (ACC-09 / KAN-20).
// Restore mutates D1, so every case deletes its own account instead of using the shared seed.
test.describe("Account API – Restore account (Confluence ACC-API-TC-099..107)", () => {
  test.skip(process.env.RUN_ACCOUNT_API !== "true", SKIP_REASON.api);

  async function deletedAccount(api: AccountApi, token: string, overrides = {}) {
    const account = await createAccount(api, token, overrides);
    await adjust(api, token, account.accountId, 14_000_000, "QA before delete");
    await softDelete(api, token, account.accountId);
    return account;
  }

  test("ACC-API-TC-099 – Restore keeps all account data", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const d1 = await deletedAccount(api, token);
    const before = await accountState(api, token, d1.accountId);
    const transactionsBefore = await transactionsOf(api, token, d1.accountId);
    const summaryBefore = (await listAll(api, token)).summary;

    const response = await api.restoreAccount(token, d1.accountId);
    expect(response.status(), await response.text()).toBe(204);
    expect(await response.text()).toBe("");

    const after = await accountState(api, token, d1.accountId);
    expect(after.detail).toEqual({ ...before.detail, status: "ACTIVE" });
    expect(after.balance).toBe(before.balance);
    expect(after.adjustmentCount).toBe(before.adjustmentCount);
    expect(await transactionsOf(api, token, d1.accountId)).toEqual(transactionsBefore);
    expect((await listAll(api, token)).summary).toMatchObject({
      activeCount: summaryBefore.activeCount + 1,
      deletedCount: summaryBefore.deletedCount - 1,
    });
  });

  test("ACC-API-TC-100 – Restore an ACTIVE account", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const before = await getDetail(api, token, a1.accountId);
    await expectProblem(await api.restoreAccount(token, a1.accountId), 404, "ACCOUNT_RESTORE_FAILED");
    expect(await getDetail(api, token, a1.accountId)).toEqual(before);
  });

  test("ACC-API-TC-101 – Restore twice", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const d1 = await deletedAccount(api, token);
    expect((await api.restoreAccount(token, d1.accountId)).status()).toBe(204);
    await expectProblem(await api.restoreAccount(token, d1.accountId), 404, "ACCOUNT_RESTORE_FAILED");
  });

  test("ACC-API-TC-102 – Restore another user's DELETED account", async ({ request }) => {
    const api = new AccountApi(request);
    const u1 = await newSession(request);
    const u2 = await newSession(request);
    const b2 = await deletedAccount(api, u2.token);
    await expectProblem(await api.restoreAccount(u1.token, b2.accountId), 404, "ACCOUNT_RESTORE_FAILED");
    expect((await getDetail(api, u2.token, b2.accountId)).status).toBe("DELETED");
  });

  test("ACC-API-TC-103 – Unknown or malformed accountId", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    await expectProblem(await api.restoreAccount(token, randomUUID()), 404, "ACCOUNT_RESTORE_FAILED");
    await expectProblem(await api.restoreAccount(token, "abc"), 400, "VALIDATION_FAILED");
  });

  test("ACC-API-TC-104 – Restore while an ACTIVE account has the same Bank + Number (ACC-OPEN-009)", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const d1 = await deletedAccount(api, token);
    const a3 = await api.createAccount(token, accountPayload({ bankName: d1.bankName, accountNumber: d1.accountNumber }));
    // 409 here = backend applies the duplicate rule to DELETED accounts too (ACC-OPEN-009, question to BA).
    expect(a3.status(), `precondition: create ACTIVE account with the same Bank + Number as a DELETED one\n${await a3.text()}`).toBe(201);
    // BA 06/12: restore does not handle conflicts.
    expect((await api.restoreAccount(token, d1.accountId)).status()).toBe(204);
    const sameCouple = (await listAll(api, token, { status: "ACTIVE" })).items.filter(
      (item) => item.bankName === d1.bankName && item.accountNumber === d1.accountNumber,
    );
    expect(sameCouple).toHaveLength(2);
  });

  test("ACC-API-TC-105 – Restored account works normally", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const d1 = await deletedAccount(api, token);
    const { expense } = await categories(api, token);
    expect((await api.restoreAccount(token, d1.accountId)).status()).toBe(204);
    expect((await api.createAdjustment(token, d1.accountId, { targetBalance: 13_000_000 })).status()).toBe(201);
    const update = await api.updateAccount(token, d1.accountId, { accountName: "QA Restored", bankName: d1.bankName, accountNumber: d1.accountNumber });
    expect(update.status(), await update.text()).toBe(200);
    await addTransaction(api, token, { accountId: d1.accountId, categoryId: expense, amount: 500_000, transactionDate: vnDate() });
    expect(await balanceOf(api, token, d1.accountId)).toBe(12_500_000);
  });

  test("ACC-API-TC-106 – Two concurrent restore requests", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const d1 = await deletedAccount(api, token);
    const before = await getDetail(api, token, d1.accountId);
    const responses = await Promise.all([api.restoreAccount(token, d1.accountId), api.restoreAccount(token, d1.accountId)]);
    expect(responses.map((response) => response.status()).sort()).toEqual([204, 404]);
    await expectProblem(responses.find((response) => response.status() === 404)!, 404, "ACCOUNT_RESTORE_FAILED");
    expect(await getDetail(api, token, d1.accountId)).toEqual({ ...before, status: "ACTIVE" });
  });

  test("ACC-API-TC-107 – Restore without token", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const d1 = await deletedAccount(api, token);
    await expectProblem(await api.restoreAccount(undefined, d1.accountId), 401, "UNAUTHENTICATED");
    expect((await getDetail(api, token, d1.accountId)).status).toBe("DELETED");
  });
});
