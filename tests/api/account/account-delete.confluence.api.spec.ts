import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { AccountApi } from "../../../api-clients/account/account.api.js";
import {
  SKIP_REASON,
  accountState,
  addTransaction,
  adjust,
  adjustmentsOf,
  categories,
  createAccount,
  deleteEndpointMissing,
  disclosed,
  expectProblem,
  getDetail,
  listAll,
  newSession,
  readOnlyDeletedAccount,
  softDelete,
  transactionsOf,
} from "../../../fixtures/account.fixture.js";
import { vnDate } from "../../../test-data/account/account.data.js";
import type { AccountList } from "../../../types/account.types.js";

/**
 * ACC-08 Delete account, decided with BA on the URD thread on 07/12 (soft delete, 204, errors
 * 400/401/404/409 ACCOUNT_NOT_ACTIVE). Not yet in URD / API Contract v14 (ACC-OPEN-001):
 * the cases run (and fail with the 405/404 body) while the route is not deployed; none is skipped.
 */
test.describe("Account API – Delete account (Confluence ACC-API-TC-108..117)", () => {
  test.skip(process.env.RUN_ACCOUNT_API !== "true", SKIP_REASON.api);

  test("ACC-API-TC-108 – Soft delete an ACTIVE account with balance and history", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    await createAccount(api, token, { initialBalance: 2_000_000 });
    await adjust(api, token, a1.accountId, 14_100_000);
    const { expense, income } = await categories(api, token);
    await addTransaction(api, token, { accountId: a1.accountId, categoryId: expense, amount: 200_000 });
    await addTransaction(api, token, { accountId: a1.accountId, categoryId: income, amount: 100_000 });
    const before = await getDetail(api, token, a1.accountId);
    expect(before.currentBalance, "precondition: balance 14.000.000").toBe(14_000_000);
    const summaryBefore = (await listAll(api, token)).summary;
    const adjustmentsBefore = await adjustmentsOf(api, token, a1.accountId);
    const transactionsBefore = await transactionsOf(api, token, a1.accountId);

    await softDelete(api, token, a1.accountId);
    // softDelete asserted 204; the route must not return a body.
    const after = await getDetail(api, token, a1.accountId);
    expect(after).toEqual({ ...before, status: "DELETED" });

    const defaultList = (await (await api.listAccounts(token)).json()) as AccountList;
    expect(defaultList.items.map((item) => item.accountId)).not.toContain(a1.accountId);
    const deletedList = (await (await api.listAccounts(token, { status: "DELETED" })).json()) as AccountList;
    expect(deletedList.items.map((item) => item.accountId)).toContain(a1.accountId);
    expect(defaultList.summary).toMatchObject({
      activeCount: summaryBefore.activeCount - 1,
      deletedCount: summaryBefore.deletedCount + 1,
      totalBalance: summaryBefore.totalBalance - 14_000_000,
    });
    expect(await adjustmentsOf(api, token, a1.accountId)).toEqual(adjustmentsBefore);
    expect(await transactionsOf(api, token, a1.accountId)).toEqual(transactionsBefore);
  });

  test("ACC-API-TC-109 – Delete an account with zero balance", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const account = await createAccount(api, token, { initialBalance: 0 });
    const response = await api.deleteAccount(token, account.accountId);
    expect(response.status(), `DELETE /accounts/{id} (ACC-08) must return 204 (SIT 09/12 answers 405)\n${await response.text()}`).toBe(204);
    expect(await response.text()).toBe("");
    expect((await getDetail(api, token, account.accountId)).status).toBe("DELETED");
  });

  test("ACC-API-TC-110 – Delete an account that is already DELETED", async ({ request }) => {
    const api = new AccountApi(request);
    const { session, accountId } = await readOnlyDeletedAccount(api, request);
    const before = await getDetail(api, session.token, accountId);
    await expectProblem(await api.deleteAccount(session.token, accountId), 409, "ACCOUNT_NOT_ACTIVE");
    expect(await getDetail(api, session.token, accountId)).toEqual(before);
  });

  test("ACC-API-TC-111 – Delete another user's account", async ({ request }) => {
    const api = new AccountApi(request);
    const u1 = await newSession(request);
    const u2 = await newSession(request);
    // Prove the route exists before relying on its 404.
    await softDelete(api, u1.token, (await createAccount(api, u1.token)).accountId);
    const b1 = await createAccount(api, u2.token);
    const foreign = await expectProblem(await api.deleteAccount(u1.token, b1.accountId), 404, "ACCOUNT_NOT_FOUND");
    const missing = await expectProblem(await api.deleteAccount(u1.token, randomUUID()), 404, "ACCOUNT_NOT_FOUND");
    expect(disclosed(foreign)).toEqual(disclosed(missing));
    expect((await getDetail(api, u2.token, b1.accountId)).status).toBe("ACTIVE");
  });

  test("ACC-API-TC-112 – Unknown or malformed accountId", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    await softDelete(api, token, (await createAccount(api, token)).accountId);
    await expectProblem(await api.deleteAccount(token, randomUUID()), 404, "ACCOUNT_NOT_FOUND");
    await expectProblem(await api.deleteAccount(token, "abc"), 400, "VALIDATION_FAILED");
  });

  test("ACC-API-TC-113 – Delete without or with invalid token", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    await softDelete(api, token, (await createAccount(api, token)).accountId);
    const a1 = await createAccount(api, token);
    await expectProblem(await api.deleteAccount(undefined, a1.accountId), 401, "UNAUTHENTICATED");
    await expectProblem(await api.deleteAccount("invalid-token", a1.accountId), 401, "UNAUTHENTICATED");
    expect((await getDetail(api, token, a1.accountId)).status).toBe("ACTIVE");
  });

  test("ACC-API-TC-114 – A deleted account accepts no new writes", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const d1 = await createAccount(api, token);
    const { expense } = await categories(api, token);
    await softDelete(api, token, d1.accountId);
    const before = await accountState(api, token, d1.accountId);
    await expectProblem(await api.createAdjustment(token, d1.accountId, { targetBalance: 1_000 }), 409, "ACCOUNT_NOT_ACTIVE");
    await expectProblem(await api.updateAccount(token, d1.accountId, { accountName: "QA", bankName: d1.bankName, accountNumber: d1.accountNumber }), 409, "ACCOUNT_NOT_ACTIVE");
    await expectProblem(
      await api.createTransaction(token, { accountId: d1.accountId, categoryId: expense, amount: 1_000, transactionDate: vnDate() }),
      409,
      "ACCOUNT_NOT_ACTIVE",
    );
    expect(await accountState(api, token, d1.accountId)).toEqual(before);
    expect((await transactionsOf(api, token, d1.accountId)).items).toHaveLength(0);
  });

  test("ACC-API-TC-115 – A deleted account stays readable", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const d1 = await createAccount(api, token);
    await adjust(api, token, d1.accountId, 14_000_000);
    const before = { ...(await accountState(api, token, d1.accountId)), transactions: await transactionsOf(api, token, d1.accountId) };
    await softDelete(api, token, d1.accountId);
    const after = await accountState(api, token, d1.accountId);
    expect(after.detail).toEqual({ ...before.detail, status: "DELETED" });
    expect(after.balance).toBe(before.balance);
    expect(after.adjustmentCount).toBe(before.adjustmentCount);
    expect(await transactionsOf(api, token, d1.accountId)).toEqual(before.transactions);
  });

  test("ACC-API-TC-116 – Delete, restore, delete again", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    await softDelete(api, token, a1.accountId);
    expect((await api.restoreAccount(token, a1.accountId)).status()).toBe(204);
    expect((await api.deleteAccount(token, a1.accountId)).status()).toBe(204);
    expect(await getDetail(api, token, a1.accountId)).toMatchObject({ accountId: a1.accountId, status: "DELETED" });
  });

  test("ACC-API-TC-117 – Two concurrent delete requests", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    await softDelete(api, token, (await createAccount(api, token)).accountId);
    const a1 = await createAccount(api, token);
    const deletedBefore = (await listAll(api, token)).summary.deletedCount;
    const responses = await Promise.all([api.deleteAccount(token, a1.accountId), api.deleteAccount(token, a1.accountId)]);
    expect(responses.map((response) => response.status()).sort()).toEqual([204, 409]);
    await expectProblem(responses.find((response) => response.status() === 409)!, 409, "ACCOUNT_NOT_ACTIVE");
    expect((await listAll(api, token)).summary.deletedCount).toBe(deletedBefore + 1);
  });
});
