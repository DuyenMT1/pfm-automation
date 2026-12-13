import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { AccountApi } from "../../../api-clients/account/account.api.js";
import {
  SKIP_REASON,
  addTransaction,
  adjust,
  balanceOf,
  categories,
  createAccount,
  disclosed,
  expectProblem,
  eachCase,
  getDetail,
  listAll,
  newSession,
  transactionsOf,
} from "../../../fixtures/account.fixture.js";
import {
  UUID_PATTERN,
  vnDate,
} from "../../../test-data/account/account.data.js";

/** Field name for "Số dư sau giao dịch" is not in the contract yet (ACC-OPEN-005 / KAN-222). */
const BALANCE_AFTER_FIELD =
  process.env.ACC_BALANCE_AFTER_FIELD || "balanceAfter";

type HistoryItem = { transactionDate: string; createdAt: string } & Record<
  string,
  unknown
>;

function expectNewestFirst(items: HistoryItem[]): void {
  for (let index = 1; index < items.length; index++) {
    const newer = items[index - 1]!;
    const older = items[index]!;
    const order =
      newer.transactionDate.localeCompare(older.transactionDate) ||
      Date.parse(newer.createdAt) - Date.parse(older.createdAt);
    expect(
      order,
      `item ${index - 1} must not be older than item ${index}`,
    ).toBeGreaterThanOrEqual(0);
  }
}

// Confluence: Account – API Testcase Suite (2/2), sections 4.5 and 4.6 (ACC-06 / KAN-17, KAN-222).
test.describe("Account API – Balance and transaction history (Confluence ACC-API-TC-062..074)", () => {
  test.skip(process.env.RUN_ACCOUNT_API !== "true", SKIP_REASON.api);

  test("ACC-API-TC-062 – Balance of a newly created account", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const response = await api.getBalance(token, a1.accountId);
    expect(response.status(), await response.text()).toBe(200);
    expect(await response.json()).toEqual({
      accountId: a1.accountId,
      currentBalance: 15_000_000,
      currency: "VND",
    });
  });

  test("ACC-API-TC-063 – Balance reflects adjustments and transactions everywhere", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const { expense, income } = await categories(api, token);
    const steps: Array<[string, () => Promise<unknown>, number]> = [
      [
        "adjust to 14.880.000",
        () => adjust(api, token, a1.accountId, 14_880_000),
        14_880_000,
      ],
      [
        "EXPENSE 80.000",
        () =>
          addTransaction(api, token, {
            accountId: a1.accountId,
            categoryId: expense,
            amount: 80_000,
          }),
        14_800_000,
      ],
      [
        "INCOME 1.000.000",
        () =>
          addTransaction(api, token, {
            accountId: a1.accountId,
            categoryId: income,
            amount: 1_000_000,
          }),
        15_800_000,
      ],
    ];
    for (const [name, action, expected] of steps) {
      await test.step(name, async () => {
        await action();
        expect(await balanceOf(api, token, a1.accountId)).toBe(expected);
        expect((await getDetail(api, token, a1.accountId)).currentBalance).toBe(
          expected,
        );
        expect(
          (await listAll(api, token)).items.find(
            (item) => item.accountId === a1.accountId,
          )?.currentBalance,
        ).toBe(expected);
      });
    }
  });

  test("ACC-API-TC-064 – Balance of another user's or an unknown account", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const u1 = await newSession(request);
    const u2 = await newSession(request);
    const b1 = await createAccount(api, u2.token);
    const foreign = await expectProblem(
      await api.getBalance(u1.token, b1.accountId),
      404,
      "ACCOUNT_NOT_FOUND",
    );
    const missing = await expectProblem(
      await api.getBalance(u1.token, randomUUID()),
      404,
      "ACCOUNT_NOT_FOUND",
    );
    expect(disclosed(foreign)).toEqual(disclosed(missing));
  });

  test("ACC-API-TC-065 – Balance with malformed accountId (ACC-OPEN-010)", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    await expectProblem(
      await api.getBalance(token, "abc"),
      400,
      "VALIDATION_FAILED",
    );
  });

  test("ACC-API-TC-066 – Balance without token", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    await expectProblem(
      await api.getBalance(undefined, a1.accountId),
      401,
      "UNAUTHENTICATED",
    );
  });

  /** A1 with transactions on D-2, D-1 and two on D (the TC-067 precondition). */
  async function accountWithDatedTransactions(api: AccountApi, token: string) {
    const a1 = await createAccount(api, token);
    const { expense, income } = await categories(api, token);
    const dates = { d2: vnDate(-2), d1: vnDate(-1), d: vnDate(0) };
    await addTransaction(api, token, {
      accountId: a1.accountId,
      categoryId: expense,
      amount: 10_000,
      transactionDate: dates.d2,
    });
    await addTransaction(api, token, {
      accountId: a1.accountId,
      categoryId: income,
      amount: 20_000,
      transactionDate: dates.d1,
    });
    await addTransaction(api, token, {
      accountId: a1.accountId,
      categoryId: expense,
      amount: 30_000,
      transactionDate: dates.d,
    });
    await new Promise((resolve) => setTimeout(resolve, 1_500)); // distinct createdAt on the same day
    await addTransaction(api, token, {
      accountId: a1.accountId,
      categoryId: income,
      amount: 40_000,
      transactionDate: dates.d,
    });
    return { a1, dates };
  }

  test("ACC-API-TC-067 – History sorted newest first with required fields", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const { a1 } = await accountWithDatedTransactions(api, token);
    const { items } = await transactionsOf(api, token, a1.accountId);
    expect(items).toHaveLength(4);
    expectNewestFirst(items as HistoryItem[]);
    expect(items[0]?.amount, "same-day items ordered by createdAt desc").toBe(
      40_000,
    );
    for (const item of items) {
      expect(item.transactionId).toMatch(UUID_PATTERN);
      for (const field of [
        "transactionDate",
        "createdAt",
        "transactionType",
        "description",
      ])
        expect(item).toHaveProperty(field);
      expect(["MONEY_IN", "MONEY_OUT"]).toContain(item.direction);
      expect(item.amount as number).toBeGreaterThanOrEqual(0);
    }
  });

  test("ACC-API-TC-068 – Date range filter is inclusive", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const { a1, dates } = await accountWithDatedTransactions(api, token);
    const datesOf = async (params: Record<string, string>) =>
      (await transactionsOf(api, token, params)).items
        .map((item) => item.transactionDate)
        .sort();
    expect(await datesOf({ startDate: dates.d1, endDate: dates.d1 })).toEqual([
      dates.d1,
    ]);
    expect(await datesOf({ startDate: dates.d1, endDate: dates.d })).toEqual([
      dates.d1,
      dates.d,
      dates.d,
    ]);
    expect(await datesOf({ startDate: dates.d1 })).toEqual([
      dates.d1,
      dates.d,
      dates.d,
    ]);
  });

  test("ACC-API-TC-069 – Invalid history query parameters", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const invalid: Array<Record<string, string | number>> = [
      { startDate: vnDate(0), endDate: vnDate(-1) },
      { startDate: "06-12-2026" },
      { size: 0 },
      { page: -1 },
    ];
    await eachCase(
      invalid,
      (params) => JSON.stringify(params),
      async (params) => {
        await expectProblem(
          await api.listAccountTransactions(token, a1.accountId, params),
          400,
          "VALIDATION_FAILED",
        );
      },
    );
  });

  test("ACC-API-TC-070 – History contains only the selected account", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const a2 = await createAccount(api, token);
    const { expense } = await categories(api, token);
    const mine = await addTransaction(api, token, {
      accountId: a1.accountId,
      categoryId: expense,
      amount: 11_000,
    });
    await addTransaction(api, token, {
      accountId: a2.accountId,
      categoryId: expense,
      amount: 22_000,
    });
    const { items } = await transactionsOf(api, token, a1.accountId);
    expect(items.map((item) => item.transactionId)).toEqual([
      mine.transactionId,
    ]);
  });

  test("ACC-API-TC-071 – History of another user's account", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const u1 = await newSession(request);
    const u2 = await newSession(request);
    const b1 = await createAccount(api, u2.token);
    const { expense } = await categories(api, u2.token);
    await addTransaction(api, u2.token, {
      accountId: b1.accountId,
      categoryId: expense,
      amount: 5_000,
    });
    const response = await api.listAccountTransactions(u1.token, b1.accountId);
    const body = await expectProblem(response, 404, "ACCOUNT_NOT_FOUND");
    expect(body).not.toHaveProperty("items");
  });

  test("ACC-API-TC-072 – Empty history", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const body = await transactionsOf(api, token, a1.accountId);
    expect(body.items).toEqual([]);
    expect(body.pagination.totalElements).toBe(0);
  });

  test("ACC-API-TC-073 – Each history item carries the balance after the transaction (KAN-222)", async ({
    request,
  }) => {
    // Known gap kept visible on purpose: fails until the backend adds the field (ACC-OPEN-005).
    test
      .info()
      .annotations.push({
        type: "issue",
        description:
          "KAN-222 / ACC-OPEN-005: balance-after field missing from GET /transactions/{accountId}",
      });
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token, { initialBalance: 1_000_000 });
    const { expense, income } = await categories(api, token);
    await addTransaction(api, token, {
      accountId: a1.accountId,
      categoryId: expense,
      amount: 100_000,
    });
    await new Promise((resolve) => setTimeout(resolve, 1_500));
    await addTransaction(api, token, {
      accountId: a1.accountId,
      categoryId: income,
      amount: 50_000,
    });
    const { items } = await transactionsOf(api, token, a1.accountId);
    expect(
      items.map((item) => item[BALANCE_AFTER_FIELD]),
      `field "${BALANCE_AFTER_FIELD}" (set ACC_BALANCE_AFTER_FIELD once named)`,
    ).toEqual([950_000, 900_000]);
  });

  test("ACC-API-TC-074 – History without token", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    await expectProblem(
      await api.listAccountTransactions(undefined, a1.accountId),
      401,
      "UNAUTHENTICATED",
    );
  });
});
