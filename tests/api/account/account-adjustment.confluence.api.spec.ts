import { randomUUID } from "node:crypto";
import { test, expect } from "@playwright/test";
import { AccountApi } from "../../../api-clients/account/account.api.js";
import {
  SKIP_REASON,
  accountState,
  addTransaction,
  adjust,
  adjustmentsOf,
  balanceOf,
  categories,
  createAccount,
  eachCase,
  expectFieldError,
  expectProblem,
  newSession,
  readOnlyDeletedAccount,
} from "../../../fixtures/account.fixture.js";
import {
  MONEY,
  UUID_PATTERN,
  jsonWithRawNumber,
  rawJsonHasNumber,
  vnDate,
} from "../../../test-data/account/account.data.js";
import type { Adjustment } from "../../../types/account.types.js";

// Confluence: Account – API Testcase Suite (2/2), sections 4.7 and 4.8 (ACC-07 / KAN-18).
test.describe("Account API – Balance adjustment (Confluence ACC-API-TC-075..098)", () => {
  test.skip(process.env.RUN_ACCOUNT_API !== "true", SKIP_REASON.api);

  test("ACC-API-TC-075 – Adjust balance down", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const response = await api.createAdjustment(token, a1.accountId, {
      targetBalance: 14_880_000,
      reason: "Đối soát số dư thực tế",
    });
    expect(response.status(), await response.text()).toBe(201);
    const body = (await response.json()) as Adjustment;
    expect(body.adjustmentId).toMatch(UUID_PATTERN);
    expect(body).toMatchObject({
      previousBalance: 15_000_000,
      targetBalance: 14_880_000,
      currentBalance: 14_880_000,
      adjustmentAmount: -120_000,
      reason: "Đối soát số dư thực tế",
    });
    expect(await balanceOf(api, token, a1.accountId)).toBe(14_880_000);
  });

  test("ACC-API-TC-076 – Adjust balance up", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    expect(await adjust(api, token, a1.accountId, 15_500_000)).toMatchObject({
      adjustmentAmount: 500_000,
      currentBalance: 15_500_000,
    });
  });

  test("ACC-API-TC-077 – Adjust balance to zero", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    expect(await adjust(api, token, a1.accountId, 0)).toMatchObject({
      adjustmentAmount: -15_000_000,
      currentBalance: 0,
    });
  });

  test("ACC-API-TC-078 – targetBalance equal to the current balance", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    await expectProblem(
      await api.createAdjustment(token, a1.accountId, {
        targetBalance: 15_000_000,
      }),
      400,
      "VALIDATION_FAILED",
    );
    expect((await adjustmentsOf(api, token, a1.accountId)).items).toHaveLength(
      0,
    );
    expect(await balanceOf(api, token, a1.accountId)).toBe(15_000_000);
  });

  test("ACC-API-TC-079 – targetBalance missing or invalid", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const before = await accountState(api, token, a1.accountId);
    const cases: Array<[string, Record<string, unknown>, string | string[]]> = [
      ["missing", { reason: "QA" }, "VALIDATION_FAILED"],
      ["null", { targetBalance: null }, "VALIDATION_FAILED"],
      ["-1", { targetBalance: -1 }, "VALIDATION_FAILED"],
      ["1000.5", { targetBalance: 1000.5 }, "VALIDATION_FAILED"],
      [
        '"1000"',
        { targetBalance: "1000" },
        ["VALIDATION_FAILED", "REQUEST_BODY_INVALID"],
      ],
    ];
    await eachCase(
      cases,
      ([name]) => name,
      async ([, body, code]) =>
        expectProblem(
          await api.createAdjustment(token, a1.accountId, body),
          400,
          code,
        ),
    );
    expect(await accountState(api, token, a1.accountId)).toEqual(before);
  });

  test("ACC-API-TC-080 – targetBalance 19 digits accepted, 20 rejected (ACC-OPEN-003)", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const ok = await api.createAdjustment(
      token,
      a1.accountId,
      jsonWithRawNumber({}, "targetBalance", MONEY.nineteenDigits),
    );
    const raw = await ok.text();
    expect(ok.status(), raw).toBe(201);
    expect(
      rawJsonHasNumber(raw, "targetBalance", MONEY.nineteenDigits),
      raw,
    ).toBe(true);
    expect(
      rawJsonHasNumber(raw, "currentBalance", MONEY.nineteenDigits),
      raw,
    ).toBe(true);
    await expectFieldError(
      await api.createAdjustment(
        token,
        a1.accountId,
        jsonWithRawNumber({}, "targetBalance", MONEY.twentyDigits),
      ),
      "targetBalance",
    );
  });

  test("ACC-API-TC-081 – reason at most 500 characters after trim", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const reason500 = "r".repeat(500);
    expect(
      (await adjust(api, token, a1.accountId, 14_000_000, `  ${reason500}  `))
        .reason,
    ).toBe(reason500);
    await expectFieldError(
      await api.createAdjustment(token, a1.accountId, {
        targetBalance: 13_000_000,
        reason: "r".repeat(501),
      }),
      "reason",
    );
  });

  test("ACC-API-TC-082 – Blank reason is stored as null", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    expect(
      (await adjust(api, token, a1.accountId, 14_000_000)).reason,
    ).toBeNull();
    expect(
      (await adjust(api, token, a1.accountId, 13_000_000, "   ")).reason,
    ).toBeNull();
    expect(
      (await adjust(api, token, a1.accountId, 12_000_000, "  abc  ")).reason,
    ).toBe("abc");
  });

  test("ACC-API-TC-083 – Idempotency-Key header validation", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    await expectProblem(
      await api.createAdjustment(
        token,
        a1.accountId,
        { targetBalance: 1_000 },
        null,
      ),
      400,
      "VALIDATION_FAILED",
    );
    await expectProblem(
      await api.createAdjustment(
        token,
        a1.accountId,
        { targetBalance: 2_000 },
        "   ",
      ),
      400,
      "VALIDATION_FAILED",
    );
    await expectProblem(
      await api.createAdjustment(
        token,
        a1.accountId,
        { targetBalance: 3_000 },
        "k".repeat(65),
      ),
      400,
      "VALIDATION_FAILED",
    );
    expect((await adjustmentsOf(api, token, a1.accountId)).items).toHaveLength(
      0,
    );
    const oneChar = await api.createAdjustment(
      token,
      a1.accountId,
      { targetBalance: 4_000 },
      randomUUID().slice(0, 1),
    );
    expect(oneChar.status(), await oneChar.text()).toBe(201);
    const sixtyFour = await api.createAdjustment(
      token,
      a1.accountId,
      { targetBalance: 5_000 },
      randomUUID().replace(/-/g, "").repeat(2),
    );
    expect(sixtyFour.status(), await sixtyFour.text()).toBe(201);
  });

  test("ACC-API-TC-084 – Replay with the same key and payload (ACC-OPEN-006)", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const key = randomUUID();
    const first = await api.createAdjustment(
      token,
      a1.accountId,
      { targetBalance: 14_000_000 },
      key,
    );
    expect(first.status(), await first.text()).toBe(201);
    const replay = await api.createAdjustment(
      token,
      a1.accountId,
      { targetBalance: 14_000_000 },
      key,
    );
    expect(replay.status(), await replay.text()).toBe(201);
    expect((await replay.json()).adjustmentId).toBe(
      (await first.json()).adjustmentId,
    );
    expect((await adjustmentsOf(api, token, a1.accountId)).items).toHaveLength(
      1,
    );
    expect(await balanceOf(api, token, a1.accountId)).toBe(14_000_000);
  });

  test("ACC-API-TC-085 – Reusing a key for a different payload", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const key = randomUUID();
    expect(
      (
        await api.createAdjustment(
          token,
          a1.accountId,
          { targetBalance: 14_000_000 },
          key,
        )
      ).status(),
    ).toBe(201);
    await expectProblem(
      await api.createAdjustment(
        token,
        a1.accountId,
        { targetBalance: 13_000_000 },
        key,
      ),
      409,
      "IDEMPOTENCY_KEY_REUSED",
    );
    expect(await balanceOf(api, token, a1.accountId)).toBe(14_000_000);
    expect((await adjustmentsOf(api, token, a1.accountId)).items).toHaveLength(
      1,
    );
  });

  test("ACC-API-TC-086 – Adjusting a DELETED account", async ({ request }) => {
    const api = new AccountApi(request);
    const { session, accountId } = await readOnlyDeletedAccount(api, request);
    const before = await accountState(api, session.token, accountId);
    await expectProblem(
      await api.createAdjustment(session.token, accountId, {
        targetBalance: before.balance + 1,
      }),
      409,
      "ACCOUNT_NOT_ACTIVE",
    );
    expect(await accountState(api, session.token, accountId)).toEqual(before);
  });

  test("ACC-API-TC-087 – Adjusting another user's account", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const u1 = await newSession(request);
    const u2 = await newSession(request);
    const b1 = await createAccount(api, u2.token);
    await expectProblem(
      await api.createAdjustment(u1.token, b1.accountId, { targetBalance: 1 }),
      404,
      "ACCOUNT_NOT_FOUND",
    );
    expect(await balanceOf(api, u2.token, b1.accountId)).toBe(15_000_000);
  });

  test("ACC-API-TC-088 – Unknown or malformed accountId", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    await expectProblem(
      await api.createAdjustment(token, randomUUID(), { targetBalance: 1 }),
      404,
      "ACCOUNT_NOT_FOUND",
    );
    await expectProblem(
      await api.createAdjustment(token, "abc", { targetBalance: 1 }),
      400,
      "VALIDATION_FAILED",
    );
  });

  test("ACC-API-TC-089 – transactionDate and createdAt are generated by the backend", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const sentAt = Date.now();
    const response = await api.createAdjustment(token, a1.accountId, {
      targetBalance: 14_000_000,
      transactionDate: "2020-01-01",
      createdAt: "2020-01-01T00:00:00Z",
      previousBalance: 1,
    });
    if (response.status() === 400) return; // rejecting unknown fields also satisfies the case
    expect(response.status(), await response.text()).toBe(201);
    const body = (await response.json()) as Adjustment;
    expect(body.transactionDate).toBe(vnDate());
    expect(body.createdAt).toMatch(/Z$|[+-]00:00$/);
    expect(Math.abs(Date.parse(body.createdAt) - sentAt)).toBeLessThanOrEqual(
      60_000,
    );
    expect(body.previousBalance).toBe(15_000_000);
  });

  test("ACC-API-TC-090 – Two concurrent adjustments with different keys (ACC-OPEN-007)", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token, { initialBalance: 1_000_000 });
    const responses = await Promise.all([
      api.createAdjustment(token, a1.accountId, { targetBalance: 2_000_000 }),
      api.createAdjustment(token, a1.accountId, { targetBalance: 3_000_000 }),
    ]);
    const accepted = responses.filter(
      (response) => response.status() === 201,
    ).length;
    for (const rejected of responses.filter(
      (response) => response.status() !== 201,
    )) {
      expect(
        (await rejected.json()).errorCode,
        "a rejected concurrent request must carry an errorCode",
      ).toBeTruthy();
    }
    const { items } = await adjustmentsOf(api, token, a1.accountId);
    expect(items).toHaveLength(accepted);
    // items are newest first: each record must start from the previous record's target (no lost update).
    const chronological = [...items].reverse();
    expect(chronological[0]?.previousBalance).toBe(1_000_000);
    for (let index = 1; index < chronological.length; index++) {
      expect(chronological[index]!.previousBalance).toBe(
        chronological[index - 1]!.targetBalance,
      );
    }
    expect(await balanceOf(api, token, a1.accountId)).toBe(
      items[0]!.targetBalance,
    );
  });

  test("ACC-API-TC-091 – Malformed JSON", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    await expectProblem(
      await api.createAdjustment(token, a1.accountId, '{"targetBalance":'),
      400,
      "REQUEST_BODY_INVALID",
    );
    expect(await balanceOf(api, token, a1.accountId)).toBe(15_000_000);
  });

  test("ACC-API-TC-092 – Adjust without token", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    await expectProblem(
      await api.createAdjustment(undefined, a1.accountId, { targetBalance: 1 }),
      401,
      "UNAUTHENTICATED",
    );
    expect(await balanceOf(api, token, a1.accountId)).toBe(15_000_000);
  });

  test("ACC-API-TC-093 – Adjustment history newest first with computed amount", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    for (const target of [14_000_000, 13_000_000, 13_500_000])
      await adjust(api, token, a1.accountId, target, `QA ${target}`);
    const { items } = await adjustmentsOf(api, token, a1.accountId);
    expect(items.map((item) => item.targetBalance)).toEqual([
      13_500_000, 13_000_000, 14_000_000,
    ]);
    for (const item of items) {
      expect(item.adjustmentId).toMatch(UUID_PATTERN);
      for (const field of [
        "transactionDate",
        "createdAt",
        "previousBalance",
        "reason",
      ])
        expect(item).toHaveProperty(field);
      expect(item.adjustmentAmount).toBe(
        item.targetBalance - item.previousBalance,
      );
    }
  });

  test("ACC-API-TC-094 – Adjustment history excludes transactions and other accounts", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const a2 = await createAccount(api, token);
    const mine = await adjust(api, token, a1.accountId, 14_000_000);
    const { expense, income } = await categories(api, token);
    await addTransaction(api, token, {
      accountId: a1.accountId,
      categoryId: expense,
      amount: 10_000,
    });
    await addTransaction(api, token, {
      accountId: a1.accountId,
      categoryId: income,
      amount: 20_000,
    });
    await adjust(api, token, a2.accountId, 1_000);
    expect(
      (await adjustmentsOf(api, token, a1.accountId)).items.map(
        (item) => item.adjustmentId,
      ),
    ).toEqual([mine.adjustmentId]);
  });

  test("ACC-API-TC-095 – Empty adjustment history", async ({ request }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    const body = await adjustmentsOf(api, token, a1.accountId);
    expect(body.items).toEqual([]);
    expect(body.pagination.totalElements).toBe(0);
  });

  test("ACC-API-TC-096 – Adjustment history pagination and invalid parameters", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    for (const target of [14_000_000, 13_000_000, 13_500_000])
      await adjust(api, token, a1.accountId, target);
    const page1 = await adjustmentsOf(api, token, a1.accountId, {
      size: 2,
      page: 1,
    });
    expect(page1.items).toHaveLength(1);
    expect(page1.pagination).toMatchObject({ totalElements: 3, totalPages: 2 });
    expect(
      (await api.listAdjustments(token, a1.accountId, { size: 100 })).status(),
    ).toBe(200);
    for (const params of [{ page: -1 }, { size: 0 }, { size: 101 }]) {
      await expectProblem(
        await api.listAdjustments(token, a1.accountId, params),
        400,
        "VALIDATION_FAILED",
      );
    }
  });

  test("ACC-API-TC-097 – Adjustment history of another user's or malformed account", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const u1 = await newSession(request);
    const u2 = await newSession(request);
    const b1 = await createAccount(api, u2.token);
    await expectProblem(
      await api.listAdjustments(u1.token, b1.accountId),
      404,
      "ACCOUNT_NOT_FOUND",
    );
    await expectProblem(
      await api.listAdjustments(u1.token, "abc"),
      400,
      "VALIDATION_FAILED",
    );
  });

  test("ACC-API-TC-098 – Adjustment history without token", async ({
    request,
  }) => {
    const api = new AccountApi(request);
    const { token } = await newSession(request);
    const a1 = await createAccount(api, token);
    await expectProblem(
      await api.listAdjustments(undefined, a1.accountId),
      401,
      "UNAUTHENTICATED",
    );
  });
});
