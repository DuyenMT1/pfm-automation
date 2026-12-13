import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { AccountApi } from "../../../api-clients/account/account.api.js";
import {
  SKIP_REASON,
  createAccount,
  disclosed,
  expectProblem,
  eachCase,
  getDetail,
  listAll,
  newSession,
  readOnlyDeletedAccount,
  softDelete,
} from "../../../fixtures/account.fixture.js";
import type { AccountList } from "../../../types/account.types.js";

const ITEM_FIELDS = ["accountId", "accountName", "bankName", "accountNumber", "currency", "currentBalance", "status"];

// Confluence: Account – API Testcase Suite (1/2), sections 4.2 (ACC-02 / KAN-14) and 4.3 (ACC-04 / KAN-143).
test.describe("Account API – List and detail (Confluence ACC-API-TC-030..045)", () => {
  test.skip(process.env.RUN_ACCOUNT_API !== "true", SKIP_REASON.api);

  /** U1 with two ACTIVE accounts and D1 (the TC-030 precondition). */
  async function userWithActiveAndDeleted(api: AccountApi, request: Parameters<typeof newSession>[0], balances = [1_000_000, 2_500_000, 500_000]) {
    const session = await newSession(request);
    const active = [
      await createAccount(api, session.token, { initialBalance: balances[0]! }),
      await createAccount(api, session.token, { initialBalance: balances[1]! }),
    ];
    const deleted = await createAccount(api, session.token, { initialBalance: balances[2]! });
    await softDelete(api, session.token, deleted.accountId);
    return { session, active, deleted };
  }

  test("ACC-API-TC-030 – Default filter returns ACTIVE accounts only", async ({ request }) => {
    const api = new AccountApi(request);
    const { session, active } = await userWithActiveAndDeleted(api, request);
    const response = await api.listAccounts(session.token);
    expect(response.status(), await response.text()).toBe(200);
    const body = (await response.json()) as AccountList;
    expect(body.items.map((item) => item.accountId).sort()).toEqual(active.map((account) => account.accountId).sort());
    expect(body.pagination).toMatchObject({ page: 0, size: 20 });
    for (const item of body.items) {
      for (const field of ITEM_FIELDS) expect(item, `item field ${field}`).toHaveProperty(field);
      expect(item.status).toBe("ACTIVE");
    }
  });

  test("ACC-API-TC-031 – Filter status=DELETED", async ({ request }) => {
    const api = new AccountApi(request);
    const { session, deleted } = await userWithActiveAndDeleted(api, request);
    const response = await api.listAccounts(session.token, { status: "DELETED" });
    expect(response.status(), await response.text()).toBe(200);
    const body = (await response.json()) as AccountList;
    expect(body.items.map((item) => [item.accountId, item.status])).toEqual([[deleted.accountId, "DELETED"]]);
  });

  test("ACC-API-TC-032 – Filter status=ALL", async ({ request }) => {
    const api = new AccountApi(request);
    const { session, active, deleted } = await userWithActiveAndDeleted(api, request);
    const body = await listAll(api, session.token);
    expect(body.items.map((item) => item.accountId).sort()).toEqual([...active, deleted].map((account) => account.accountId).sort());
  });

  test("ACC-API-TC-033 – Summary counts and total balance (ACC-OPEN-008)", async ({ request }) => {
    const api = new AccountApi(request);
    const { session } = await userWithActiveAndDeleted(api, request);
    const first = await api.listAccounts(session.token);
    const paged = await api.listAccounts(session.token, { status: "ALL", page: 1, size: 1 });
    expect(first.status()).toBe(200);
    expect(paged.status()).toBe(200);
    const summary = ((await first.json()) as AccountList).summary;
    // Assumption pending BA: totalBalance counts ACTIVE accounts only.
    expect(summary).toEqual({ activeCount: 2, deletedCount: 1, currency: "VND", totalBalance: 3_500_000 });
    expect(((await paged.json()) as AccountList).summary).toEqual(summary);
  });

  test("ACC-API-TC-034 – Accounts of another user are not listed", async ({ request }) => {
    const api = new AccountApi(request);
    const u1 = await newSession(request);
    const u2 = await newSession(request);
    const mine = await createAccount(api, u1.token, { initialBalance: 1_000_000 });
    await createAccount(api, u2.token, { initialBalance: 7_000_000 });
    const body = await listAll(api, u1.token);
    expect(body.items.map((item) => item.accountId)).toEqual([mine.accountId]);
    expect(body.summary).toMatchObject({ activeCount: 1, deletedCount: 0, totalBalance: 1_000_000 });
  });

  test("ACC-API-TC-035 – Pagination", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const created = [];
    for (let index = 0; index < 3; index++) created.push((await createAccount(api, token)).accountId);
    const page0 = (await (await api.listAccounts(token, { size: 2, page: 0 })).json()) as AccountList;
    const page1 = (await (await api.listAccounts(token, { size: 2, page: 1 })).json()) as AccountList;
    expect(page0.items).toHaveLength(2);
    expect(page1.items).toHaveLength(1);
    expect(page0.pagination).toMatchObject({ totalElements: 3, totalPages: 2 });
    const ids = [...page0.items, ...page1.items].map((item) => item.accountId);
    expect(new Set(ids).size).toBe(3);
    expect(ids.sort()).toEqual(created.sort());
  });

  test("ACC-API-TC-036 – size=1 and size=100 are valid", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    for (const size of [1, 100]) {
      const response = await api.listAccounts(token, { size });
      expect(response.status(), await response.text()).toBe(200);
      expect(((await response.json()) as AccountList).pagination.size).toBe(size);
    }
  });

  test("ACC-API-TC-037 – Invalid query parameters", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const invalid: Array<Record<string, string | number>> = [{ page: -1 }, { size: 0 }, { size: 101 }, { page: "abc" }, { status: "FOO" }];
    await eachCase(invalid, (params) => JSON.stringify(params), async (params) => {
      await expectProblem(await api.listAccounts(token, params), 400, "VALIDATION_FAILED");
    });
  });

  test("ACC-API-TC-038 – Empty state for a new user", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const body = await listAll(api, token);
    expect(body.items).toEqual([]);
    expect(body.summary).toMatchObject({ activeCount: 0, deletedCount: 0, totalBalance: 0 });
    expect(body.pagination.totalElements).toBe(0);
  });

  test("ACC-API-TC-039 – List without or with invalid token", async ({ request }) => {
    const api = new AccountApi(request);
    await expectProblem(await api.listAccounts(undefined), 401, "UNAUTHENTICATED");
    await expectProblem(await api.listAccounts("invalid-token"), 401, "UNAUTHENTICATED");
  });

  test("ACC-API-TC-040 – View own account detail", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const createdAround = Date.now();
    const a1 = await createAccount(api, token);
    const detail = await getDetail(api, token, a1.accountId);
    expect(detail).toMatchObject({
      accountId: a1.accountId,
      currentBalance: a1.initialBalance,
      currency: "VND",
      status: "ACTIVE",
      bankName: a1.bankName,
      accountNumber: a1.accountNumber,
    });
    // ISO 8601 with timezone designator or offset.
    expect(detail.createdAt).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/);
    expect(Math.abs(Date.parse(detail.createdAt) - createdAround)).toBeLessThanOrEqual(60_000);
  });

  test("ACC-API-TC-041 – View detail of a DELETED account", async ({ request }) => {
    const api = new AccountApi(request);
    const { session, accountId } = await readOnlyDeletedAccount(api, request);
    expect((await getDetail(api, session.token, accountId)).status).toBe("DELETED");
  });

  test("ACC-API-TC-042 – Detail of another user's account is indistinguishable from not found", async ({ request }) => {
    const api = new AccountApi(request);
    const u1 = await newSession(request);
    const u2 = await newSession(request);
    const b1 = await createAccount(api, u2.token);
    const foreign = await expectProblem(await api.getAccount(u1.token, b1.accountId), 404, "ACCOUNT_NOT_FOUND");
    const missing = await expectProblem(await api.getAccount(u1.token, randomUUID()), 404, "ACCOUNT_NOT_FOUND");
    expect(disclosed(foreign)).toEqual(disclosed(missing));
  });

  test("ACC-API-TC-043 – Unknown accountId", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    await expectProblem(await api.getAccount(token, randomUUID()), 404, "ACCOUNT_NOT_FOUND");
  });

  test("ACC-API-TC-044 – accountId is not a UUID", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    for (const accountId of ["abc", "123"]) {
      await expectProblem(await api.getAccount(token, accountId), 400, "VALIDATION_FAILED");
    }
  });

  test("ACC-API-TC-045 – Detail without token", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    await expectProblem(await api.getAccount(undefined, a1.accountId), 401, "UNAUTHENTICATED");
  });
});
