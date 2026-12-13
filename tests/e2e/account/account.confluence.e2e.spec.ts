import { test, expect, type APIRequestContext, type Page } from "@playwright/test";
import { AccountApi } from "../../../api-clients/account/account.api.js";
import { AuthenticationApi } from "../../../api-clients/authentication/authentication.api.js";
import {
  SKIP_REASON,
  addTransaction,
  adjust,
  adjustmentsOf,
  balanceOf,
  categories,
  countAccounts,
  createAccount,
  expectProblem,
  getDetail,
  listAll,
  newSession,
  softDelete,
  transactionsOf,
  type Session,
} from "../../../fixtures/account.fixture.js";
import { ACCOUNT_ROUTES, AccountPage, isApiCall } from "../../../pages/account/account.page.js";
import { MONEY, moneyPattern, rawJsonHasNumber, uniqueAccountNumber, uniqueBankName, vnDate, vnDisplayDate } from "../../../test-data/account/account.data.js";

const ACCOUNTS_PATH = /\/api\/v1\/accounts$/;
const ACCOUNT_PATH = /\/api\/v1\/accounts\/[^/]+$/;
const ADJUSTMENTS_PATH = /\/adjustments$/;

type Ctx = { api: AccountApi; session: Session; ui: AccountPage; uiToken: string };

/** Synthetic user via API, then UI login; returns the token the app itself received. */
async function start(page: Page, request: APIRequestContext): Promise<Ctx> {
  const api = new AccountApi(request);
  const session = await newSession(request, "e2e.acc");
  const ui = new AccountPage(page);
  const loginResponse = page.waitForResponse(isApiCall("POST", /\/auth\/sessions$/));
  await ui.login(session.email, session.password);
  const uiToken = (await (await loginResponse).json()).accessToken as string;
  return { api, session, ui, uiToken };
}

async function createThroughUi(ctx: Ctx, data: { accountName: string; bankName: string; accountNumber: string; initialBalance: string }) {
  await ctx.ui.openCreate();
  await ctx.ui.fillAccountForm(data);
  const created = ctx.ui.page.waitForResponse(isApiCall("POST", ACCOUNTS_PATH));
  await ctx.ui.createSubmit().click();
  return created;
}

async function adjustThroughUi(ctx: Ctx, accountId: string, target: string, reason?: string) {
  await ctx.ui.openAdjust(accountId);
  const created = ctx.ui.page.waitForResponse(isApiCall("POST", ADJUSTMENTS_PATH));
  await ctx.ui.adjust(target, reason);
  return created;
}

async function deleteThroughUi(ctx: Ctx, accountId: string) {
  await ctx.ui.openDetail(accountId);
  await ctx.ui.deleteButton().click();
  await expect(ctx.ui.dialog()).toContainText("Xóa tài khoản?");
  const deleted = ctx.ui.page.waitForResponse(isApiCall("DELETE", ACCOUNT_PATH));
  await ctx.ui.dialog().getByRole("button", { name: /^xóa$/i }).click();
  return deleted;
}

async function restoreThroughUi(ctx: Ctx, bankName: string) {
  await ctx.ui.openList();
  await ctx.ui.card(ctx.ui.deletedGroup(), bankName).click();
  const restored = ctx.ui.page.waitForResponse(isApiCall("POST", /\/restore$/));
  await ctx.ui.dialog().getByRole("button", { name: /^(xác nhận|khôi phục)$/i }).click();
  return restored;
}

test.describe("Account E2E – Confluence E2E Testcase Suite", () => {
  test.skip(process.env.RUN_ACCOUNT_E2E !== "true", SKIP_REASON.e2e);

  test("ACC-E2E-TC-001 – Create, list and detail stay consistent", async ({ page, request }) => {
    const ctx = await start(page, request);
    const data = { accountName: "QA Lương", bankName: uniqueBankName(), accountNumber: uniqueAccountNumber(), initialBalance: "15000000" };
    const created = await createThroughUi(ctx, data);
    expect(created.status()).toBe(201);
    const accountId = (await created.json()).accountId as string;
    await ctx.ui.openList();
    const card = ctx.ui.card(ctx.ui.activeGroup(), data.bankName);
    await expect(card).toContainText(moneyPattern(15_000_000));
    await ctx.ui.expectGroupCount(ctx.ui.activeGroup(), 1);
    await card.click();
    await expect(page.getByText(moneyPattern(15_000_000)).first()).toBeVisible();
    await expect(page.getByText(vnDisplayDate(new Date()), { exact: true })).toBeVisible();
    const list = await listAll(ctx.api, ctx.session.token);
    expect(list.items).toHaveLength(1);
    expect(list.summary.activeCount).toBe(1);
    expect(await getDetail(ctx.api, ctx.session.token, accountId)).toMatchObject({
      status: "ACTIVE",
      bankName: data.bankName,
      accountNumber: data.accountNumber,
      currentBalance: 15_000_000,
    });
  });

  test("ACC-E2E-TC-002 – Lifecycle: create, edit, adjust, delete, restore, adjust again", async ({ page, request }) => {
    const ctx = await start(page, request);
    const data = { accountName: "QA Vòng đời", bankName: uniqueBankName(), accountNumber: uniqueAccountNumber(), initialBalance: "15000000" };
    const created = await createThroughUi(ctx, data);
    expect(created.status()).toBe(201);
    const accountId = (await created.json()).accountId as string;

    await ctx.ui.openEdit(accountId);
    await ctx.ui.accountNameField().fill("QA Vòng đời đã sửa");
    const saved = page.waitForResponse(isApiCall("PUT", ACCOUNT_PATH));
    await ctx.ui.saveButton().click();
    expect((await saved).status()).toBe(200);

    expect((await adjustThroughUi(ctx, accountId, "14000000")).status()).toBe(201);
    expect((await deleteThroughUi(ctx, accountId)).status()).toBe(204);
    await ctx.ui.openList();
    await expect(ctx.ui.card(ctx.ui.deletedGroup(), data.bankName)).toContainText(/đã xóa/i);

    expect((await restoreThroughUi(ctx, data.bankName)).status()).toBe(204);
    const restored = await getDetail(ctx.api, ctx.session.token, accountId);
    expect(restored).toMatchObject({ accountId, status: "ACTIVE", currentBalance: 14_000_000 });
    expect((await listAll(ctx.api, ctx.session.token)).items.find((item) => item.accountId === accountId)?.accountName).toBe("QA Vòng đời đã sửa");

    expect((await adjustThroughUi(ctx, accountId, "13000000")).status()).toBe(201);
    const { items } = await adjustmentsOf(ctx.api, ctx.session.token, accountId);
    expect(items.map((item) => item.targetBalance)).toEqual([13_000_000, 14_000_000]);
  });

  test("ACC-E2E-TC-003 – Editing identity fields keeps balance and history", async ({ page, request }) => {
    const ctx = await start(page, request);
    const a1 = await createAccount(ctx.api, ctx.session.token);
    await adjust(ctx.api, ctx.session.token, a1.accountId, 14_000_000);
    const { expense, income } = await categories(ctx.api, ctx.session.token);
    await addTransaction(ctx.api, ctx.session.token, { accountId: a1.accountId, categoryId: expense, amount: 100_000 });
    await addTransaction(ctx.api, ctx.session.token, { accountId: a1.accountId, categoryId: income, amount: 50_000 });
    const before = {
      balance: await balanceOf(ctx.api, ctx.session.token, a1.accountId),
      adjustments: await adjustmentsOf(ctx.api, ctx.session.token, a1.accountId),
      transactions: await transactionsOf(ctx.api, ctx.session.token, a1.accountId),
    };
    const changes = { accountName: "QA Định danh mới", bankName: uniqueBankName("QA Bank New"), accountNumber: uniqueAccountNumber() };
    await ctx.ui.openEdit(a1.accountId);
    await ctx.ui.fillAccountForm(changes);
    const saved = page.waitForResponse(isApiCall("PUT", ACCOUNT_PATH));
    await ctx.ui.saveButton().click();
    expect((await saved).status()).toBe(200);
    await ctx.ui.openDetail(a1.accountId);
    await expect(page.getByText(moneyPattern(before.balance)).first()).toBeVisible();
    expect(await balanceOf(ctx.api, ctx.session.token, a1.accountId)).toBe(before.balance);
    expect(await adjustmentsOf(ctx.api, ctx.session.token, a1.accountId)).toEqual(before.adjustments);
    expect(await transactionsOf(ctx.api, ctx.session.token, a1.accountId)).toEqual(before.transactions);
  });

  test("ACC-E2E-TC-004 – Income and expense update the balance everywhere", async ({ page, request }) => {
    const ctx = await start(page, request);
    const a1 = await createAccount(ctx.api, ctx.session.token);
    const { expense, income } = await categories(ctx.api, ctx.session.token);
    await addTransaction(ctx.api, ctx.session.token, { accountId: a1.accountId, categoryId: expense, amount: 200_000 });
    await addTransaction(ctx.api, ctx.session.token, { accountId: a1.accountId, categoryId: income, amount: 1_000_000 });
    const expected = moneyPattern(15_800_000);
    await ctx.ui.openList();
    await expect(ctx.ui.card(ctx.ui.activeGroup(), a1.bankName)).toContainText(expected);
    await ctx.ui.openDetail(a1.accountId);
    await expect(page.getByText(expected).first()).toBeVisible();
    await ctx.ui.openHistory(a1.accountId);
    await expect(page.getByText(expected).first()).toBeVisible();
    expect(await balanceOf(ctx.api, ctx.session.token, a1.accountId)).toBe(15_800_000);
    // Balance after each transaction: ACC-OPEN-005 / KAN-222 (expected to fail until delivered).
    test.info().annotations.push({ type: "issue", description: "KAN-222: balance after transaction" });
    const rows = ctx.ui.historyRegion().locator("ion-item, li, article");
    await expect(rows.filter({ hasText: moneyPattern(1_000_000) }).first()).toContainText(moneyPattern(15_800_000));
    await expect(rows.filter({ hasText: moneyPattern(200_000) }).first()).toContainText(moneyPattern(14_800_000));
  });

  test("ACC-E2E-TC-005 – Adjustment followed by a transaction", async ({ page, request }) => {
    const ctx = await start(page, request);
    const a1 = await createAccount(ctx.api, ctx.session.token);
    expect((await adjustThroughUi(ctx, a1.accountId, "10000000")).status()).toBe(201);
    const [adjustment] = (await adjustmentsOf(ctx.api, ctx.session.token, a1.accountId)).items;
    expect(adjustment).toMatchObject({ previousBalance: 15_000_000, targetBalance: 10_000_000, adjustmentAmount: -5_000_000 });
    const { expense } = await categories(ctx.api, ctx.session.token);
    await addTransaction(ctx.api, ctx.session.token, { accountId: a1.accountId, categoryId: expense, amount: 500_000 });
    expect(await balanceOf(ctx.api, ctx.session.token, a1.accountId)).toBe(9_500_000);
    expect((await adjustmentsOf(ctx.api, ctx.session.token, a1.accountId)).items).toEqual([adjustment]);
    await ctx.ui.openAdjust(a1.accountId);
    await expect(page.getByText(moneyPattern(9_500_000)).first()).toBeVisible();
    await expect(ctx.ui.adjustmentHistory().locator("ion-item, li, article")).toHaveCount(1);
  });

  test("ACC-E2E-TC-006 – Duplicate rule is the same on create and edit", async ({ page, request }) => {
    const ctx = await start(page, request);
    const bank = uniqueBankName("QA Bank X");
    await createAccount(ctx.api, ctx.session.token, { bankName: bank, accountNumber: "0123456789" });

    const duplicate = await createThroughUi(ctx, { accountName: "QA 1", bankName: ` ${bank.toLowerCase()} `, accountNumber: "0123456789", initialBalance: "1000" });
    expect(duplicate.status()).toBe(409);
    await ctx.ui.expectToast(/tồn tại|trùng/i);

    const other = await createThroughUi(ctx, { accountName: "QA 2", bankName: bank, accountNumber: "123456789", initialBalance: "1000" });
    expect(other.status(), "leading zero is significant").toBe(201);
    const otherId = (await other.json()).accountId as string;
    const before = await getDetail(ctx.api, ctx.session.token, otherId);

    await ctx.ui.openEdit(otherId);
    await ctx.ui.fillAccountForm({ bankName: bank.toUpperCase(), accountNumber: "0123456789" });
    const saved = page.waitForResponse(isApiCall("PUT", ACCOUNT_PATH));
    await ctx.ui.saveButton().click();
    expect((await saved).status()).toBe(409);
    expect(await getDetail(ctx.api, ctx.session.token, otherId)).toEqual(before);
  });

  test("ACC-E2E-TC-007 – A DELETED account is unusable until restored", async ({ page, request }) => {
    const ctx = await start(page, request);
    const d1 = await createAccount(ctx.api, ctx.session.token);
    const { expense } = await categories(ctx.api, ctx.session.token);
    await softDelete(ctx.api, ctx.session.token, d1.accountId);
    // Run sequentially: the transaction must apply on top of the adjusted balance.
    const writes = async () => [
      await ctx.api.createAdjustment(ctx.session.token, d1.accountId, { targetBalance: 14_000_000 }),
      await ctx.api.updateAccount(ctx.session.token, d1.accountId, { accountName: "QA Sửa D1", bankName: d1.bankName, accountNumber: d1.accountNumber }),
      await ctx.api.createTransaction(ctx.session.token, { accountId: d1.accountId, categoryId: expense, amount: 500_000, transactionDate: vnDate() }),
    ];
    for (const response of await writes()) await expectProblem(response, 409, "ACCOUNT_NOT_ACTIVE");
    expect((await restoreThroughUi(ctx, d1.bankName)).status()).toBe(204);
    const results = await writes();
    const [adjusted, updated, spent] = [results[0]!, results[1]!, results[2]!];
    expect(adjusted.status(), await adjusted.text()).toBe(201);
    expect(updated.status(), await updated.text()).toBe(200);
    expect(spent.status(), await spent.text()).toBe(201);
    expect(await balanceOf(ctx.api, ctx.session.token, d1.accountId)).toBe(13_500_000);
  });

  test("ACC-E2E-TC-008 – Users cannot see or touch each other's accounts", async ({ page, request }) => {
    const ctx = await start(page, request);
    const u2 = await newSession(request, "e2e.acc");
    const b1 = await createAccount(ctx.api, u2.token);
    const b2 = await createAccount(ctx.api, u2.token);
    await softDelete(ctx.api, u2.token, b2.accountId);
    const before = { b1: await getDetail(ctx.api, u2.token, b1.accountId), b2: await getDetail(ctx.api, u2.token, b2.accountId) };

    await ctx.ui.openList();
    await expect(page.getByText(b1.bankName)).toHaveCount(0);
    await expect(page.getByText(b2.bankName)).toHaveCount(0);
    await ctx.ui.goto(ACCOUNT_ROUTES.detail(b1.accountId));
    await expect(page.getByText(b1.bankName)).toHaveCount(0);

    const token = ctx.session.token;
    const notFound = [
      ctx.api.getAccount(token, b1.accountId),
      ctx.api.updateAccount(token, b1.accountId, { accountName: "x", bankName: "x", accountNumber: "1" }),
      ctx.api.getBalance(token, b1.accountId),
      ctx.api.listAdjustments(token, b1.accountId),
      ctx.api.createAdjustment(token, b1.accountId, { targetBalance: 1 }),
      ctx.api.listAccountTransactions(token, b1.accountId),
    ];
    for (const response of await Promise.all(notFound)) await expectProblem(response, 404, "ACCOUNT_NOT_FOUND");
    await expectProblem(await ctx.api.restoreAccount(token, b2.accountId), 404, "ACCOUNT_RESTORE_FAILED");
    expect(await getDetail(ctx.api, u2.token, b1.accountId)).toEqual(before.b1);
    expect(await getDetail(ctx.api, u2.token, b2.accountId)).toEqual(before.b2);
  });

  test("ACC-E2E-TC-009 – Network failure after the server processed an adjustment (ACC-OPEN-006)", async ({ page, request }) => {
    const ctx = await start(page, request);
    const a1 = await createAccount(ctx.api, ctx.session.token);
    const keys: string[] = [];
    let first = true;
    await page.route("**/accounts/*/adjustments", async (route) => {
      if (route.request().method() !== "POST") return route.continue();
      keys.push(route.request().headers()["idempotency-key"] ?? "");
      if (!first) return route.continue();
      first = false;
      await route.fetch(); // reaches the server...
      await route.abort("connectionreset"); // ...but the app sees a network error
    });
    await ctx.ui.openAdjust(a1.accountId);
    await ctx.ui.adjust("14000000");
    await expect.poll(() => keys.length).toBeGreaterThanOrEqual(1);
    if (keys.length === 1) await ctx.ui.submitAdjustment(); // user retries if the app did not
    await expect.poll(() => keys.length).toBeGreaterThanOrEqual(2);
    await page.waitForLoadState("networkidle");
    expect(new Set(keys).size, "retry must reuse the Idempotency-Key").toBe(1);
    expect((await adjustmentsOf(ctx.api, ctx.session.token, a1.accountId)).items).toHaveLength(1);
    expect(await balanceOf(ctx.api, ctx.session.token, a1.accountId)).toBe(14_000_000);
    await expect(page.getByText(/phải khác số dư hiện tại/i)).toHaveCount(0);
  });

  test("ACC-E2E-TC-010 – Session revoked while on an account screen", async ({ page, request }) => {
    const ctx = await start(page, request);
    const a1 = await createAccount(ctx.api, ctx.uiToken);
    await ctx.ui.openAdjust(a1.accountId);
    expect((await new AuthenticationApi(request).logout(ctx.uiToken)).status()).toBe(204);
    const created = page.waitForResponse(isApiCall("POST", ADJUSTMENTS_PATH));
    await ctx.ui.adjust("14000000");
    const response = await created;
    expect(response.status()).toBe(401);
    expect((await response.json()).errorCode).toBe("UNAUTHENTICATED");
    await expect(page.getByText(/đăng nhập lại/i).first().or(page.getByRole("heading", { name: /^đăng nhập$/i }))).toBeVisible();
    expect(await balanceOf(ctx.api, ctx.session.token, a1.accountId)).toBe(15_000_000);
  });

  test("ACC-E2E-TC-011 – Counts and total balance follow every action (ACC-OPEN-008)", async ({ page, request }) => {
    const ctx = await start(page, request);
    const a1 = await createAccount(ctx.api, ctx.session.token, { initialBalance: 1_000_000 });
    const d1 = await createAccount(ctx.api, ctx.session.token, { initialBalance: 500_000 });
    await softDelete(ctx.api, ctx.session.token, d1.accountId);

    const check = async (totalBalance: number) => {
      const { summary } = await listAll(ctx.api, ctx.session.token);
      expect(summary.totalBalance, "totalBalance counts ACTIVE accounts only (assumption)").toBe(totalBalance);
      await ctx.ui.openList();
      await ctx.ui.expectGroupCount(ctx.ui.activeGroup(), summary.activeCount);
      await ctx.ui.expectGroupCount(ctx.ui.deletedGroup(), summary.deletedCount);
    };
    expect((await createThroughUi(ctx, { accountName: "QA A2", bankName: uniqueBankName(), accountNumber: uniqueAccountNumber(), initialBalance: "2000000" })).status()).toBe(201);
    await check(3_000_000);
    expect((await adjustThroughUi(ctx, a1.accountId, "3000000")).status()).toBe(201);
    await check(5_000_000);
    expect((await restoreThroughUi(ctx, d1.bankName)).status()).toBe(204);
    await check(5_500_000);
  });

  test("ACC-E2E-TC-012 – Restore creates two ACTIVE accounts with the same Bank + Number (ACC-OPEN-009)", async ({ page, request }) => {
    const ctx = await start(page, request);
    const d1 = await createAccount(ctx.api, ctx.session.token);
    await softDelete(ctx.api, ctx.session.token, d1.accountId);
    const a3 = await ctx.api.createAccount(ctx.session.token, { accountName: "QA A3", bankName: d1.bankName, accountNumber: d1.accountNumber, initialBalance: 1_000 });
    // 409 here = backend applies the duplicate rule to DELETED accounts too (ACC-OPEN-009, question to BA).
    expect(a3.status(), `precondition: create ACTIVE account with the same Bank + Number as a DELETED one\n${await a3.text()}`).toBe(201);

    expect((await restoreThroughUi(ctx, d1.bankName)).status(), "BA 06/12: restore does not handle conflicts").toBe(204);
    const rename = await ctx.api.updateAccount(ctx.session.token, d1.accountId, { accountName: "QA D1 đổi tên", bankName: d1.bankName, accountNumber: d1.accountNumber });
    // Record the behaviour for BA: a 409 here means the account can never be edited again.
    test.info().annotations.push({ type: "ACC-OPEN-009", description: `PUT after restore returned ${rename.status()}` });
    expect((await adjustThroughUi(ctx, d1.accountId, "14000000")).status()).toBe(201);
  });

  test("ACC-E2E-TC-013 – 19-digit amounts are exact in UI and API (ACC-OPEN-003)", async ({ page, request }) => {
    const ctx = await start(page, request);
    const data = { accountName: "QA 19 số", bankName: uniqueBankName(), accountNumber: uniqueAccountNumber(), initialBalance: MONEY.nineteenDigits };
    const created = await createThroughUi(ctx, data);
    const createdRaw = await created.text();
    expect(created.status(), createdRaw).toBe(201);
    expect(rawJsonHasNumber(createdRaw, "initialBalance", MONEY.nineteenDigits), createdRaw).toBe(true);
    const accountId = JSON.parse(createdRaw).accountId as string;
    await ctx.ui.openList();
    await expect(ctx.ui.card(ctx.ui.activeGroup(), data.bankName)).toContainText(moneyPattern(MONEY.nineteenDigits));
    await ctx.ui.openDetail(accountId);
    await expect(page.getByText(moneyPattern(MONEY.nineteenDigits)).first()).toBeVisible();

    const adjusted = await adjustThroughUi(ctx, accountId, MONEY.nineteenDigitsPlusOne);
    const raw = await adjusted.text();
    expect(adjusted.status(), raw).toBe(201);
    expect(rawJsonHasNumber(raw, "adjustmentAmount", "1"), raw).toBe(true);
    expect(rawJsonHasNumber(raw, "targetBalance", MONEY.nineteenDigitsPlusOne), raw).toBe(true);
    const balanceRaw = await (await ctx.api.getBalance(ctx.session.token, accountId)).text();
    expect(rawJsonHasNumber(balanceRaw, "currentBalance", MONEY.nineteenDigitsPlusOne), balanceRaw).toBe(true);
  });

  test("ACC-E2E-TC-014 – Deleting an account with balance and history (ACC-08)", async ({ page, request }) => {
    const ctx = await start(page, request);
    const a1 = await createAccount(ctx.api, ctx.session.token);
    await createAccount(ctx.api, ctx.session.token, { initialBalance: 2_000_000 });
    await adjust(ctx.api, ctx.session.token, a1.accountId, 14_100_000);
    const { expense, income } = await categories(ctx.api, ctx.session.token);
    await addTransaction(ctx.api, ctx.session.token, { accountId: a1.accountId, categoryId: expense, amount: 200_000 });
    await addTransaction(ctx.api, ctx.session.token, { accountId: a1.accountId, categoryId: income, amount: 100_000 });
    const before = {
      detail: await getDetail(ctx.api, ctx.session.token, a1.accountId),
      adjustments: await adjustmentsOf(ctx.api, ctx.session.token, a1.accountId),
      transactions: await transactionsOf(ctx.api, ctx.session.token, a1.accountId),
      summary: (await listAll(ctx.api, ctx.session.token)).summary,
    };
    expect(before.detail.currentBalance, "precondition").toBe(14_000_000);

    expect((await deleteThroughUi(ctx, a1.accountId)).status()).toBe(204);
    await expect(page).toHaveURL(new RegExp(`${ACCOUNT_ROUTES.list}$`));
    await expect(page.locator("ion-toast").first()).toBeVisible();
    await expect(ctx.ui.card(ctx.ui.deletedGroup(), a1.bankName)).toBeVisible();
    const after = (await listAll(ctx.api, ctx.session.token)).summary;
    expect(after).toMatchObject({ activeCount: before.summary.activeCount - 1, deletedCount: before.summary.deletedCount + 1, totalBalance: 2_000_000 });
    await ctx.ui.expectGroupCount(ctx.ui.activeGroup(), after.activeCount);

    expect(await getDetail(ctx.api, ctx.session.token, a1.accountId)).toEqual({ ...before.detail, status: "DELETED" });
    expect(await adjustmentsOf(ctx.api, ctx.session.token, a1.accountId)).toEqual(before.adjustments);
    expect(await transactionsOf(ctx.api, ctx.session.token, a1.accountId)).toEqual(before.transactions);

    const token = ctx.session.token;
    await expectProblem(await ctx.api.createAdjustment(token, a1.accountId, { targetBalance: 1 }), 409, "ACCOUNT_NOT_ACTIVE");
    await expectProblem(await ctx.api.updateAccount(token, a1.accountId, { accountName: "x", bankName: a1.bankName, accountNumber: a1.accountNumber }), 409, "ACCOUNT_NOT_ACTIVE");
    await expectProblem(
      await ctx.api.createTransaction(token, { accountId: a1.accountId, categoryId: expense, amount: 1_000, transactionDate: vnDate() }),
      409,
      "ACCOUNT_NOT_ACTIVE",
    );

    expect((await restoreThroughUi(ctx, a1.bankName)).status()).toBe(204);
    expect((await ctx.api.createAdjustment(token, a1.accountId, { targetBalance: 13_000_000 })).status()).toBe(201);
    expect((await listAll(ctx.api, token)).summary.totalBalance).toBe(15_000_000);
    expect(await countAccounts(ctx.api, token)).toBe(2);
  });
});

