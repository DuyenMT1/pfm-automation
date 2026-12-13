import { test, expect, type APIRequestContext, type Page, type Request } from "@playwright/test";
import { AccountApi } from "../../../api-clients/account/account.api.js";
import {
  SKIP_REASON,
  addTransaction,
  adjust,
  adjustmentsOf,
  balanceOf,
  categories,
  countAccounts,
  createAccount,
  getDetail,
  listAll,
  newSession,
  softDelete,
  type Session,
} from "../../../fixtures/account.fixture.js";
import { ACCOUNT_ROUTES, AccountPage, isApiCall } from "../../../pages/account/account.page.js";
import {
  MONEY,
  digitsOfLength,
  moneyPattern,
  stringOfLength,
  uniqueAccountNumber,
  uniqueBankName,
  vnDate,
  vnDisplayDate,
} from "../../../test-data/account/account.data.js";
import type { Account, CreateAccountRequest } from "../../../types/account.types.js";

/** Fixed createdAt for UI-024: 18:30 UTC on 08/12 is 01:30 on 09/12 in Vietnam, whatever time the suite runs. */
const CREATED_AT_UTC_EVENING = "2026-12-08T18:30:00Z";

const ACCOUNTS_PATH = /\/api\/v1\/accounts$/;
const ACCOUNT_PATH = /\/api\/v1\/accounts\/[^/]+$/;
const ERRORS = {
  accountName: /vui lòng nhập tên tài khoản|tên tài khoản (không|phải)/i,
  bankName: /vui lòng nhập (tên )?ngân hàng|tên ngân hàng (không|phải)/i,
  accountNumber: /vui lòng nhập số tài khoản|số tài khoản (không|phải)/i,
  initialBalance: /vui lòng nhập số dư ban đầu|số dư ban đầu (không|phải)/i,
};

type Ctx = { api: AccountApi; session: Session; ui: AccountPage; accounts: Account[] };

/** Synthetic user + accounts through the API, then log in through the UI. */
async function setup(page: Page, request: APIRequestContext, accounts: Array<Partial<CreateAccountRequest>> = [{}]): Promise<Ctx> {
  const api = new AccountApi(request);
  const session = await newSession(request, "ui.acc");
  const created: Account[] = [];
  for (const overrides of accounts) created.push(await createAccount(api, session.token, overrides));
  const ui = new AccountPage(page);
  await ui.login(session.email, session.password);
  return { api, session, ui, accounts: created };
}

/** Collect the requests matching method + path from now on. */
function track(page: Page, method: string, path: RegExp): Request[] {
  const seen: Request[] = [];
  page.on("request", (request) => {
    if (request.method() === method && path.test(new URL(request.url()).pathname)) seen.push(request);
  });
  return seen;
}

/** The value is either refused by the input or flagged as an error and never saved. */
async function expectRejectedInput(ui: AccountPage, field: ReturnType<AccountPage["field"]>, value: string, error: RegExp) {
  await field.fill(value);
  const kept = await field.inputValue();
  if (kept.length < value.length) return; // maxlength blocked the extra character
  await expect(ui.fieldError(error)).toBeVisible();
}

test.describe("Account UI – Confluence UI Testcase Suite (Mobile Web)", () => {
  test.skip(process.env.RUN_ACCOUNT_UI !== "true", SKIP_REASON.ui);

  // ---------------- ACC-SCR-02 Create account ----------------

  test("ACC-UI-TC-001 – Create screen shows every component", async ({ page, request }) => {
    const { ui } = await setup(page, request, []);
    await ui.openList();
    await ui.addAccountButton().click();
    await expect(page).toHaveURL(new RegExp(`${ACCOUNT_ROUTES.create}$`));
    for (const field of [ui.accountNameField(), ui.bankNameField(), ui.accountNumberField(), ui.initialBalanceField()]) {
      await expect(field).toBeVisible();
    }
    await expect(ui.createSubmit()).toBeVisible();
  });

  test("ACC-UI-TC-002 – Submit with every required field empty", async ({ page, request }) => {
    const { ui } = await setup(page, request, []);
    await ui.openCreate();
    const posts = track(page, "POST", ACCOUNTS_PATH);
    await ui.createSubmit().click();
    for (const error of Object.values(ERRORS)) await expect(ui.fieldError(error)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`${ACCOUNT_ROUTES.create}$`));
    expect(posts).toHaveLength(0);
  });

  test("ACC-UI-TC-003 – Create account successfully", async ({ page, request }) => {
    const { ui, api, session } = await setup(page, request, []);
    const data = { accountName: "QA Lương", bankName: uniqueBankName(), accountNumber: uniqueAccountNumber(), initialBalance: "15000000" };
    await ui.openCreate();
    await ui.fillAccountForm(data);
    const created = page.waitForResponse(isApiCall("POST", ACCOUNTS_PATH));
    await ui.createSubmit().click();
    expect((await created).status()).toBe(201);
    await ui.openList();
    const card = ui.card(ui.activeGroup(), data.bankName);
    await expect(card).toContainText(data.accountNumber);
    await expect(card).toContainText(moneyPattern(15_000_000));
    await expect(card).toContainText(/đang hoạt động/i);
    await ui.expectGroupCount(ui.activeGroup(), 1);
    expect(await countAccounts(api, session.token)).toBe(1);
  });

  test("ACC-UI-TC-004 – Whitespace-only text fields are treated as empty", async ({ page, request }) => {
    const { ui, api, session } = await setup(page, request, []);
    await ui.openCreate();
    await ui.fillAccountForm({ accountName: "   ", bankName: "   ", accountNumber: "   ", initialBalance: "1000" });
    await ui.createSubmit().click();
    for (const error of [ERRORS.accountName, ERRORS.bankName, ERRORS.accountNumber]) await expect(ui.fieldError(error)).toBeVisible();
    expect(await countAccounts(api, session.token)).toBe(0);
  });

  for (const [id, key, max, make] of [
    ["005", "accountName", 100, stringOfLength],
    ["006", "bankName", 100, stringOfLength],
    ["007", "accountNumber", 50, digitsOfLength],
  ] as const) {
    test(`ACC-UI-TC-${id} – ${key} ${max} characters accepted, ${max + 1} rejected`, async ({ page, request }) => {
      const { ui, api, session } = await setup(page, request, []);
      const base = { accountName: "QA Biên", bankName: uniqueBankName(), accountNumber: uniqueAccountNumber(), initialBalance: "1000" };
      const atMax = make(max);
      await ui.openCreate();
      await ui.fillAccountForm({ ...base, [key]: atMax });
      const created = page.waitForResponse(isApiCall("POST", ACCOUNTS_PATH));
      await ui.createSubmit().click();
      expect((await created).status()).toBe(201);
      expect((await listAll(api, session.token)).items.map((item) => item[key])).toContain(atMax);

      await ui.openCreate();
      await ui.fillAccountForm({ ...base, bankName: uniqueBankName() });
      const field = { accountName: ui.accountNameField(), bankName: ui.bankNameField(), accountNumber: ui.accountNumberField() }[key];
      await expectRejectedInput(ui, field, make(max + 1), ERRORS[key]);
      await ui.createSubmit().click();
      await page.waitForLoadState("networkidle");
      const lengths = (await listAll(api, session.token)).items.map((item) => (item[key] ?? "").length);
      expect(Math.max(...lengths)).toBeLessThanOrEqual(max);
    });
  }

  test("ACC-UI-TC-008 – Invalid initial balance input", async ({ page, request }) => {
    const { ui, api, session } = await setup(page, request, []);
    await ui.openCreate();
    await expect(ui.initialBalanceField()).toHaveAttribute("inputmode", /numeric|decimal/);
    const posts = track(page, "POST", ACCOUNTS_PATH);
    for (const value of ["-1000", "1000,5", "abc", "1e5"]) {
      await test.step(value, async () => {
        await ui.fillAccountForm({ accountName: "QA Số dư", bankName: uniqueBankName(), accountNumber: uniqueAccountNumber(), initialBalance: value });
        const kept = await ui.initialBalanceField().inputValue();
        // Either the field refuses the characters or an inline error is shown.
        if (/[-,eE]|[a-df-zA-DF-Z]/.test(kept)) await expect(ui.fieldError(ERRORS.initialBalance)).toBeVisible();
      });
    }
    await ui.createSubmit().click();
    await page.waitForLoadState("networkidle");
    for (const post of posts) {
      const balance = (post.postDataJSON() as { initialBalance: unknown }).initialBalance;
      expect(Number.isInteger(balance) && (balance as number) >= 0, `sent initialBalance ${String(balance)}`).toBe(true);
    }
    for (const item of (await listAll(api, session.token)).items) expect(item.currentBalance).toBeGreaterThanOrEqual(0);
  });

  test("ACC-UI-TC-009 – Initial balance is formatted while typing (KAN-157)", async ({ page, request }) => {
    const { ui } = await setup(page, request, []);
    await ui.openCreate();
    await ui.fillAccountForm({ accountName: "QA Format", bankName: uniqueBankName(), accountNumber: uniqueAccountNumber() });
    const balance = ui.initialBalanceField();
    await balance.click();
    await balance.pressSequentially("15000000");
    await expect(balance).toHaveValue(/^15\.000\.000(\s*(đ|₫))?$/);
    await balance.press("End");
    await balance.press("Backspace");
    await expect(balance).toHaveValue(/^1\.500\.000(\s*(đ|₫))?$/);
    const created = page.waitForResponse(isApiCall("POST", ACCOUNTS_PATH));
    await ui.createSubmit().click();
    const response = await created;
    expect(response.request().postDataJSON().initialBalance).toBe(1_500_000);
  });

  test("ACC-UI-TC-010 – Initial balance 19 and 20 digits (ACC-OPEN-003)", async ({ page, request }) => {
    const { ui } = await setup(page, request, []);
    const bankName = uniqueBankName();
    await ui.openCreate();
    await ui.fillAccountForm({ accountName: "QA 19 số", bankName, accountNumber: uniqueAccountNumber(), initialBalance: MONEY.nineteenDigits });
    const created = page.waitForResponse(isApiCall("POST", ACCOUNTS_PATH));
    await ui.createSubmit().click();
    expect((await created).status()).toBe(201);
    await ui.openList();
    await expect(ui.card(ui.activeGroup(), bankName)).toContainText(moneyPattern(MONEY.nineteenDigits));
    await ui.openCreate();
    await expectRejectedInput(ui, ui.initialBalanceField(), MONEY.twentyDigits, ERRORS.initialBalance);
  });

  test("ACC-UI-TC-011 – Duplicate bank name + account number", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const a1 = accounts[0]!;
    const data = { accountName: "QA Trùng", bankName: a1.bankName, accountNumber: a1.accountNumber!, initialBalance: "1000" };
    await ui.openCreate();
    await ui.fillAccountForm(data);
    const created = page.waitForResponse(isApiCall("POST", ACCOUNTS_PATH));
    await ui.createSubmit().click();
    const response = await created;
    expect(response.status()).toBe(409);
    expect((await response.json()).errorCode).toBe("ACCOUNT_ALREADY_EXISTS");
    await ui.expectToast(/tồn tại|trùng/i);
    await expect(page).toHaveURL(new RegExp(`${ACCOUNT_ROUTES.create}$`));
    await expect(ui.bankNameField()).toHaveValue(data.bankName);
    await expect(ui.accountNumberField()).toHaveValue(data.accountNumber);
    expect(await countAccounts(api, session.token)).toBe(1);
  });

  test("ACC-UI-TC-012 – Duplicate with different case and surrounding spaces", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const a1 = accounts[0]!;
    await ui.openCreate();
    await ui.fillAccountForm({ accountName: "QA Trùng", bankName: `  ${a1.bankName.toUpperCase()} `, accountNumber: a1.accountNumber!, initialBalance: "1000" });
    const created = page.waitForResponse(isApiCall("POST", ACCOUNTS_PATH));
    await ui.createSubmit().click();
    expect((await created).status()).toBe(409);
    await ui.expectToast(/tồn tại|trùng/i);
    expect(await countAccounts(api, session.token)).toBe(1);
  });

  test("ACC-UI-TC-013 – Account number keeps its leading zeros", async ({ page, request }) => {
    const { ui, api, session } = await setup(page, request, []);
    const bankName = uniqueBankName();
    await ui.openCreate();
    await ui.fillAccountForm({ accountName: "QA Số 0", bankName, accountNumber: "000123456789", initialBalance: "1000" });
    const created = page.waitForResponse(isApiCall("POST", ACCOUNTS_PATH));
    await ui.createSubmit().click();
    expect((await created).status()).toBe(201);
    await ui.openList();
    await expect(ui.card(ui.activeGroup(), bankName)).toContainText("000123456789");
    const accountId = (await listAll(api, session.token)).items[0]!.accountId;
    await ui.openDetail(accountId);
    await expect(page.getByText("000123456789", { exact: true })).toBeVisible();
  });

  test("ACC-UI-TC-014 – Tapping Create several times creates one account", async ({ page, request }) => {
    const { ui, api, session } = await setup(page, request, []);
    await ui.openCreate();
    await ui.fillAccountForm({ accountName: "QA Double", bankName: uniqueBankName(), accountNumber: uniqueAccountNumber(), initialBalance: "1000" });
    const posts = track(page, "POST", ACCOUNTS_PATH);
    const submit = ui.createSubmit();
    await Promise.all([0, 1, 2].map(() => submit.click({ force: true, timeout: 2_000 }).catch(() => undefined)));
    await page.waitForLoadState("networkidle");
    expect(posts.length, "POST /accounts sent").toBeLessThanOrEqual(1);
    expect(await countAccounts(api, session.token)).toBe(1);
    await expect(page.locator("ion-toast").filter({ hasText: /tồn tại|trùng/i })).toHaveCount(0);
  });

  test("ACC-UI-TC-015 – Leaving Create without saving", async ({ page, request }) => {
    const { ui, api, session } = await setup(page, request, []);
    await ui.openCreate();
    await ui.fillAccountForm({ accountName: "QA Chưa lưu", bankName: uniqueBankName() });
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${ACCOUNT_ROUTES.list}$`));
    expect(await countAccounts(api, session.token)).toBe(0);
  });

  // ---------------- ACC-SCR-01 Account list ----------------

  test("ACC-UI-TC-016 – Two groups with their counts", async ({ page, request }) => {
    const { ui, api, session } = await setup(page, request, [{}, {}, {}]);
    await softDelete(api, session.token, (await listAll(api, session.token)).items[2]!.accountId);
    await ui.openList();
    await expect(ui.groupTitle(ui.activeGroup())).toHaveText(/^tài khoản đang hoạt động$/i);
    await expect(ui.groupTitle(ui.deletedGroup())).toHaveText(/^tài khoản đã xóa$/i);
    await ui.expectGroupCount(ui.activeGroup(), 2);
    await ui.expectGroupCount(ui.deletedGroup(), 1);
    await expect(ui.addAccountButton()).toHaveText(/\+?\s*thêm tài khoản/i);
  });

  test("ACC-UI-TC-017 – Content of an ACTIVE card", async ({ page, request }) => {
    const { ui, accounts } = await setup(page, request);
    const a1 = accounts[0]!;
    await ui.openList();
    const card = ui.card(ui.activeGroup(), a1.bankName);
    await expect(card).toContainText(a1.accountNumber!);
    await expect(card).toContainText(moneyPattern(a1.currentBalance));
    await expect(card).toContainText(/đang hoạt động/i);
  });

  test("ACC-UI-TC-018 – Content of a DELETED card", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const d1 = accounts[0]!;
    await softDelete(api, session.token, d1.accountId);
    await ui.openList();
    const card = ui.card(ui.deletedGroup(), d1.bankName);
    await expect(card).toContainText(d1.accountNumber!);
    await expect(card).toContainText(moneyPattern(d1.currentBalance));
    await expect(card).toContainText(/đã xóa/i);
  });

  test("ACC-UI-TC-019 – Tapping an ACTIVE card opens its detail", async ({ page, request }) => {
    const { ui, accounts } = await setup(page, request);
    await ui.openList();
    await ui.card(ui.activeGroup(), accounts[0]!.bankName).click();
    await expect(page).toHaveURL(new RegExp(`${ACCOUNT_ROUTES.detail(accounts[0]!.accountId)}$`));
    await expect(ui.heading(/^chi tiết tài khoản$/i)).toBeVisible();
  });

  test("ACC-UI-TC-020 – Empty state", async ({ page, request }) => {
    const { ui } = await setup(page, request, []);
    await ui.openList();
    await expect(ui.addAccountButton()).toBeVisible();
    await ui.expectGroupCount(ui.activeGroup(), 0);
    await ui.expectGroupCount(ui.deletedGroup(), 0);
  });

  test("ACC-UI-TC-021 – Long values do not break the card layout", async ({ page, request }) => {
    const bankName = stringOfLength(100);
    const { ui } = await setup(page, request, [{ bankName, accountNumber: digitsOfLength(50), initialBalance: 1_000_000_000_000_000 }]);
    await ui.openList();
    const card = ui.card(ui.activeGroup(), bankName.slice(0, 20));
    await expect(card).toBeVisible();
    const viewport = page.viewportSize()!;
    const box = (await card.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  });

  test("ACC-UI-TC-022 – More than 20 accounts are all reachable", async ({ page, request }) => {
    test.setTimeout(120_000);
    const { ui } = await setup(page, request, Array.from({ length: 22 }, () => ({})));
    await ui.openList();
    await ui.expectGroupCount(ui.activeGroup(), 22);
    const cards = ui.activeGroup().locator(`a[href*='${ACCOUNT_ROUTES.list}/']`);
    for (let attempt = 0; attempt < 10 && (await cards.count()) < 22; attempt++) {
      await cards.last().scrollIntoViewIfNeeded();
      await page.mouse.wheel(0, 2_000);
      await page.waitForTimeout(500);
    }
    await expect(cards).toHaveCount(22);
  });

  // ---------------- ACC-SCR-03 Detail ----------------

  test("ACC-UI-TC-023 – Detail screen shows all information", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const a1 = accounts[0]!;
    const detail = await getDetail(api, session.token, a1.accountId);
    await ui.openDetail(a1.accountId);
    await expect(page.getByText(moneyPattern(15_000_000)).first()).toBeVisible();
    await expect(page.getByText(/đang hoạt động/i).first()).toBeVisible();
    await expect(page.getByText(a1.bankName, { exact: true })).toBeVisible();
    await expect(page.getByText(a1.accountNumber!, { exact: true })).toBeVisible();
    await expect(page.getByText(vnDisplayDate(detail.createdAt), { exact: true })).toBeVisible();
    for (const action of [/điều chỉnh số dư/i, /chỉnh sửa tài khoản/i, /lịch sử giao dịch/i]) await expect(ui.detailAction(action)).toBeVisible();
    await expect(ui.deleteButton()).toBeVisible();
  });

  test("ACC-UI-TC-024 – Created date uses Vietnam time", async ({ page, request }) => {
    const { ui, accounts } = await setup(page, request);
    // The backend stamps createdAt "now"; pin it to an evening-UTC instant so the case is deterministic.
    await page.route(ACCOUNT_PATH, async (route) => {
      if (route.request().method() !== "GET") return route.fallback();
      const response = await route.fetch();
      await route.fulfill({ response, json: { ...(await response.json()), createdAt: CREATED_AT_UTC_EVENING } });
    });
    await ui.openDetail(accounts[0]!.accountId);
    const vietnamDate = vnDisplayDate(CREATED_AT_UTC_EVENING);
    const utcDate = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC" }).format(new Date(CREATED_AT_UTC_EVENING));
    expect(vietnamDate).not.toBe(utcDate);
    await expect(page.getByText(vietnamDate, { exact: true })).toBeVisible();
    await expect(page.getByText(utcDate, { exact: true })).toHaveCount(0);
  });

  test("ACC-UI-TC-025 – Detail actions navigate to the right screens", async ({ page, request }) => {
    const { ui, accounts } = await setup(page, request);
    const id = accounts[0]!.accountId;
    for (const [action, route] of [
      [/điều chỉnh số dư/i, ACCOUNT_ROUTES.adjust(id)],
      [/chỉnh sửa tài khoản/i, ACCOUNT_ROUTES.edit(id)],
      [/lịch sử giao dịch/i, ACCOUNT_ROUTES.history(id)],
    ] as const) {
      await ui.openDetail(id);
      await ui.detailAction(action).click();
      await expect(page).toHaveURL(new RegExp(`${route}$`));
    }
  });

  test("ACC-UI-TC-026 – Delete shows a confirmation popup", async ({ page, request }) => {
    const { ui, accounts } = await setup(page, request);
    const deletes = track(page, "DELETE", ACCOUNT_PATH);
    await ui.openDetail(accounts[0]!.accountId);
    await ui.deleteButton().click();
    const dialog = ui.dialog();
    await expect(dialog).toContainText("Xóa tài khoản?");
    await expect(dialog).toContainText(
      "Tài khoản sẽ được chuyển vào mục Tài khoản đã xóa và không dùng được cho giao dịch mới. Bạn có thể khôi phục sau.",
    );
    await expect(dialog.getByRole("button", { name: /^hủy$/i })).toBeVisible();
    await expect(dialog.getByRole("button", { name: /^xóa$/i })).toBeVisible();
    expect(deletes).toHaveLength(0);
  });

  // ---------------- ACC-SCR-04 Edit ----------------

  test("ACC-UI-TC-027 – Edit form is prefilled", async ({ page, request }) => {
    const { ui, accounts } = await setup(page, request);
    const a1 = accounts[0]!;
    await ui.openDetail(a1.accountId);
    await ui.detailAction(/chỉnh sửa tài khoản/i).click();
    await expect(ui.accountNameField()).toHaveValue(a1.accountName);
    await expect(ui.bankNameField()).toHaveValue(a1.bankName);
    await expect(ui.accountNumberField()).toHaveValue(a1.accountNumber!);
    await expect(page.getByLabel(/số dư/i).filter({ visible: true })).toHaveCount(0);
    await expect(ui.saveButton()).toBeVisible();
    await expect(ui.cancelButton()).toBeVisible();
  });

  test("ACC-UI-TC-028 – Save changes successfully", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const a1 = accounts[0]!;
    const before = await getDetail(api, session.token, a1.accountId);
    const changes = { accountName: "QA Đã sửa", bankName: uniqueBankName("QA Edit"), accountNumber: uniqueAccountNumber() };
    await ui.openEdit(a1.accountId);
    await ui.fillAccountForm(changes);
    const saved = page.waitForResponse(isApiCall("PUT", ACCOUNT_PATH));
    await ui.saveButton().click();
    expect((await saved).status()).toBe(200);
    await ui.openDetail(a1.accountId);
    await expect(page.getByText(changes.bankName, { exact: true })).toBeVisible();
    await expect(page.getByText(changes.accountNumber, { exact: true })).toBeVisible();
    await expect(page.getByText(vnDisplayDate(before.createdAt), { exact: true })).toBeVisible();
    await expect(page.getByText(moneyPattern(before.currentBalance)).first()).toBeVisible();
    await ui.openList();
    await expect(ui.card(ui.activeGroup(), changes.bankName)).toBeVisible();
  });

  test("ACC-UI-TC-029 – Name and bank cleared on edit", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const before = await getDetail(api, session.token, accounts[0]!.accountId);
    await ui.openEdit(accounts[0]!.accountId);
    const puts = track(page, "PUT", ACCOUNT_PATH);
    await ui.fillAccountForm({ accountName: "", bankName: "   " });
    await ui.saveButton().click();
    await expect(ui.fieldError(ERRORS.accountName)).toBeVisible();
    await expect(ui.fieldError(ERRORS.bankName)).toBeVisible();
    expect(puts).toHaveLength(0);
    expect(await getDetail(api, session.token, accounts[0]!.accountId)).toEqual(before);
  });

  test("ACC-UI-TC-030 – Length boundaries on edit", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const id = accounts[0]!.accountId;
    const boundary = { accountName: stringOfLength(100), bankName: stringOfLength(100), accountNumber: digitsOfLength(50) };
    await ui.openEdit(id);
    await ui.fillAccountForm(boundary);
    const saved = page.waitForResponse(isApiCall("PUT", ACCOUNT_PATH));
    await ui.saveButton().click();
    expect((await saved).status()).toBe(200);
    const afterSave = await getDetail(api, session.token, id);
    await ui.openEdit(id);
    await expectRejectedInput(ui, ui.accountNameField(), stringOfLength(101), ERRORS.accountName);
    await expectRejectedInput(ui, ui.bankNameField(), stringOfLength(101), ERRORS.bankName);
    await expectRejectedInput(ui, ui.accountNumberField(), digitsOfLength(51), ERRORS.accountNumber);
    await ui.saveButton().click();
    await page.waitForLoadState("networkidle");
    const after = await getDetail(api, session.token, id);
    expect(after.bankName.length).toBeLessThanOrEqual(100);
    expect((after.accountNumber ?? "").length).toBeLessThanOrEqual(50);
    expect(afterSave.bankName).toBe(boundary.bankName);
  });

  test("ACC-UI-TC-031 – Clearing the account number on edit (ACC-OPEN-004)", async ({ page, request }) => {
    const { ui, accounts } = await setup(page, request);
    const a1 = accounts[0]!;
    await ui.openEdit(a1.accountId);
    await ui.accountNumberField().fill("");
    const saved = page.waitForResponse(isApiCall("PUT", ACCOUNT_PATH));
    await ui.saveButton().click();
    expect((await saved).status()).toBe(200);
    await ui.openDetail(a1.accountId);
    await expect(page.getByText(/\bnull\b|\bundefined\b/i)).toHaveCount(0);
    await ui.openList();
    await expect(ui.card(ui.activeGroup(), a1.bankName)).not.toContainText(/null|undefined/i);
  });

  test("ACC-UI-TC-032 – Editing into another account's bank + number", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request, [{}, {}]);
    const [a1, a2] = [accounts[0]!, accounts[1]!];
    const before = await getDetail(api, session.token, a2.accountId);
    await ui.openEdit(a2.accountId);
    await ui.fillAccountForm({ bankName: a1.bankName, accountNumber: a1.accountNumber! });
    const saved = page.waitForResponse(isApiCall("PUT", ACCOUNT_PATH));
    await ui.saveButton().click();
    expect((await saved).status()).toBe(409);
    await ui.expectToast(/đã được sử dụng|tồn tại|trùng/i);
    await expect(page).toHaveURL(new RegExp(`${ACCOUNT_ROUTES.edit(a2.accountId)}$`));
    expect(await getDetail(api, session.token, a2.accountId)).toEqual(before);
  });

  test("ACC-UI-TC-033 – Saving without changes is not a duplicate of itself", async ({ page, request }) => {
    const { ui, accounts } = await setup(page, request);
    await ui.openEdit(accounts[0]!.accountId);
    const save = ui.saveButton();
    if (await save.isDisabled()) return; // a disabled Save also satisfies the case
    const saved = page.waitForResponse(isApiCall("PUT", ACCOUNT_PATH));
    await save.click();
    expect((await saved).status()).toBe(200);
    await expect(page.locator("ion-toast").filter({ hasText: /đã được sử dụng|tồn tại|trùng/i })).toHaveCount(0);
  });

  test("ACC-UI-TC-034 – Cancel edit returns to Detail (BA 06/12)", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const id = accounts[0]!.accountId;
    const before = await getDetail(api, session.token, id);
    await ui.openEdit(id);
    const puts = track(page, "PUT", ACCOUNT_PATH);
    await ui.accountNameField().fill("QA Không lưu");
    await ui.cancelButton().click();
    await expect(page).toHaveURL(new RegExp(`${ACCOUNT_ROUTES.detail(id)}$`));
    expect(puts).toHaveLength(0);
    expect(await getDetail(api, session.token, id)).toEqual(before);
  });

  test("ACC-UI-TC-035 – Surrounding spaces are trimmed", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const id = accounts[0]!.accountId;
    await ui.openEdit(id);
    await ui.accountNameField().fill("  Tên mới  ");
    const saved = page.waitForResponse(isApiCall("PUT", ACCOUNT_PATH));
    await ui.saveButton().click();
    expect((await saved).status()).toBe(200);
    await ui.openEdit(id);
    await expect(ui.accountNameField()).toHaveValue("Tên mới");
    expect((await listAll(api, session.token)).items[0]?.accountName).toBe("Tên mới");
  });

  test("ACC-UI-TC-036 – Tapping Save several times", async ({ page, request }) => {
    const { ui, accounts } = await setup(page, request);
    await ui.openEdit(accounts[0]!.accountId);
    await ui.accountNameField().fill("QA Double Save");
    const puts = track(page, "PUT", ACCOUNT_PATH);
    const save = ui.saveButton();
    await Promise.all([0, 1, 2].map(() => save.click({ force: true, timeout: 2_000 }).catch(() => undefined)));
    await page.waitForLoadState("networkidle");
    expect(puts.length).toBeLessThanOrEqual(1);
    await expect(page.locator("ion-toast").filter({ hasText: /không thể|lỗi/i })).toHaveCount(0);
  });

  // ---------------- ACC-SCR-05 Transaction history ----------------

  /** A1 with EXPENSE on D-2, INCOME on D-1 and EXPENSE on D (distinct amounts). */
  async function historyFixture(page: Page, request: APIRequestContext) {
    const ctx = await setup(page, request);
    const a1 = ctx.accounts[0]!;
    const { expense, income } = await categories(ctx.api, ctx.session.token);
    const rows = [
      { date: vnDate(-2), amount: 111_000, categoryId: expense },
      { date: vnDate(-1), amount: 222_000, categoryId: income },
      { date: vnDate(0), amount: 333_000, categoryId: expense },
    ];
    for (const row of rows) {
      await addTransaction(ctx.api, ctx.session.token, { accountId: a1.accountId, categoryId: row.categoryId, amount: row.amount, transactionDate: row.date });
    }
    return { ...ctx, a1, rows };
  }

  async function setDateRange(ui: AccountPage, from: string, to: string) {
    await ui.fromDateField().fill(from);
    await ui.toDateField().fill(to);
  }

  test("ACC-UI-TC-037 – History screen content and order", async ({ page, request }) => {
    const { ui, api, session, a1 } = await historyFixture(page, request);
    await ui.openDetail(a1.accountId);
    await ui.detailAction(/lịch sử giao dịch/i).click();
    await expect(page.getByText(moneyPattern(await balanceOf(api, session.token, a1.accountId))).first()).toBeVisible();
    await expect(ui.fromDateField()).toBeVisible();
    await expect(ui.toDateField()).toBeVisible();
    const text = await ui.historyRegion().innerText();
    const positions = ["333.000", "222.000", "111.000"].map((amount) => text.indexOf(amount));
    expect(positions.every((position) => position >= 0), text).toBe(true);
    expect(positions, "newest first").toEqual([...positions].sort((a, b) => a - b));
    expect(text).toMatch(/\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}/);
    expect(text).toMatch(/tiền vào|tiền ra|[+-]\s*\d/i);
  });

  test("ACC-UI-TC-038 – Date filter includes both ends", async ({ page, request }) => {
    const { ui, a1 } = await historyFixture(page, request);
    await ui.openHistory(a1.accountId);
    await setDateRange(ui, vnDate(-1), vnDate(-1));
    await expect(ui.historyRegion()).toContainText("222.000");
    await expect(ui.historyRegion()).not.toContainText("333.000");
    await expect(ui.historyRegion()).not.toContainText("111.000");
    await setDateRange(ui, vnDate(-1), vnDate(0));
    await expect(ui.historyRegion()).toContainText("222.000");
    await expect(ui.historyRegion()).toContainText("333.000");
    await expect(ui.historyRegion()).not.toContainText("111.000");
  });

  test("ACC-UI-TC-039 – From date after To date", async ({ page, request }) => {
    const { ui, a1 } = await setup(page, request).then((ctx) => ({ ...ctx, a1: ctx.accounts[0]! }));
    await ui.openHistory(a1.accountId);
    const badCalls: string[] = [];
    page.on("request", (req) => {
      const url = new URL(req.url());
      const start = url.searchParams.get("startDate");
      const end = url.searchParams.get("endDate");
      if (start && end && start > end) badCalls.push(url.toString());
    });
    await setDateRange(ui, vnDate(0), vnDate(-1));
    await expect(page.getByText(/từ ngày không được lớn hơn đến ngày/i).or(page.getByText(/không hợp lệ/i)).first()).toBeVisible();
    expect(badCalls).toHaveLength(0);
    await expect(page.getByText(/lỗi hệ thống|internal server error/i)).toHaveCount(0);
  });

  test("ACC-UI-TC-040 – No transaction in the selected range", async ({ page, request }) => {
    const { ui, api, session, a1 } = await historyFixture(page, request);
    await ui.openHistory(a1.accountId);
    await setDateRange(ui, vnDate(-30), vnDate(-20));
    await expect(page.getByText(/chưa có giao dịch|không có (sự kiện|giao dịch)/i).first()).toBeVisible();
    await expect(page.getByText(moneyPattern(await balanceOf(api, session.token, a1.accountId))).first()).toBeVisible();
  });

  test("ACC-UI-TC-041 – Balance after each transaction (KAN-222, ACC-OPEN-005)", async ({ page, request }) => {
    test.info().annotations.push({ type: "issue", description: "KAN-222 / ACC-OPEN-005: balance after transaction not provided by the API" });
    const ctx = await setup(page, request, [{ initialBalance: 1_000_000 }]);
    const a1 = ctx.accounts[0]!;
    const { expense, income } = await categories(ctx.api, ctx.session.token);
    await addTransaction(ctx.api, ctx.session.token, { accountId: a1.accountId, categoryId: expense, amount: 100_000 });
    await addTransaction(ctx.api, ctx.session.token, { accountId: a1.accountId, categoryId: income, amount: 50_000 });
    await ctx.ui.openHistory(a1.accountId);
    const rows = ctx.ui.historyRegion().locator("ion-item, li, article");
    await expect(rows.filter({ hasText: moneyPattern(50_000) }).first()).toContainText(moneyPattern(950_000));
    await expect(rows.filter({ hasText: moneyPattern(100_000) }).first()).toContainText(moneyPattern(900_000));
  });

  // ---------------- ACC-SCR-06 Balance adjustment ----------------

  test("ACC-UI-TC-042 – Adjustment screen shows every component", async ({ page, request }) => {
    const { ui, accounts } = await setup(page, request);
    await ui.openDetail(accounts[0]!.accountId);
    await ui.detailAction(/điều chỉnh số dư/i).click();
    await expect(page.getByText(moneyPattern(15_000_000)).first()).toBeVisible();
    await expect(page.getByLabel(/số dư hiện tại/i).filter({ visible: true }).and(page.locator("input:not([readonly]):not([disabled])"))).toHaveCount(0);
    await expect(ui.targetBalanceField()).toBeVisible();
    await expect(ui.reasonField()).toBeVisible();
    await expect(ui.button(/^(kiểm tra điều chỉnh|xác nhận)/i)).toBeVisible();
    await expect(page.getByText(/lịch sử điều chỉnh/i).first()).toBeVisible();
  });

  test("ACC-UI-TC-043 – Target balance left empty", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    await ui.openAdjust(accounts[0]!.accountId);
    const posts = track(page, "POST", /\/adjustments$/);
    await ui.submitAdjustment();
    await expect(ui.fieldError(/vui lòng nhập số dư/i)).toBeVisible();
    expect(posts).toHaveLength(0);
    expect(await balanceOf(api, session.token, accounts[0]!.accountId)).toBe(15_000_000);
  });

  test("ACC-UI-TC-044 – Target balance equal to current balance", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    await ui.openAdjust(accounts[0]!.accountId);
    await ui.adjust("15000000");
    // URD: "Số dư phải khác số dư hiện tại"; the SIT build adds "thực tế".
    await expect(ui.fieldError(/số dư (thực tế )?phải khác số dư hiện tại/i)).toBeVisible();
    expect((await adjustmentsOf(api, session.token, accounts[0]!.accountId)).items).toHaveLength(0);
  });

  test("ACC-UI-TC-045 – Negative, decimal or text target balance", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    await ui.openAdjust(accounts[0]!.accountId);
    for (const value of ["-1", "100,5", "abc"]) {
      await test.step(value, async () => {
        await ui.targetBalanceField().fill(value);
        const kept = await ui.targetBalanceField().inputValue();
        if (/[-,a-z]/i.test(kept)) {
          await ui.submitAdjustment();
          await expect(ui.fieldError(/không được nhỏ hơn 0|không hợp lệ|vui lòng nhập/i)).toBeVisible();
        }
      });
    }
    expect((await adjustmentsOf(api, session.token, accounts[0]!.accountId)).items.every((item) => item.targetBalance >= 0)).toBe(true);
  });

  test("ACC-UI-TC-046 – Reason 500 and 501 characters", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const id = accounts[0]!.accountId;
    const reason500 = "r".repeat(500);
    await ui.openAdjust(id);
    const created = page.waitForResponse(isApiCall("POST", /\/adjustments$/));
    await ui.adjust("14000000", reason500);
    expect((await created).status()).toBe(201);
    expect((await adjustmentsOf(api, session.token, id)).items[0]?.reason).toBe(reason500);
    await ui.openAdjust(id);
    await expectRejectedInput(ui, ui.reasonField(), "r".repeat(501), /lý do không được vượt quá 500 ký tự/i);
  });

  test("ACC-UI-TC-047 – Adjust balance successfully", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const a1 = accounts[0]!;
    await ui.openAdjust(a1.accountId);
    const created = page.waitForResponse(isApiCall("POST", /\/adjustments$/));
    await ui.adjust("14880000", "Đối soát số dư thực tế");
    expect((await created).status()).toBe(201);
    await ui.openAdjust(a1.accountId);
    await expect(page.getByText(moneyPattern(14_880_000)).first()).toBeVisible();
    const latest = ui.adjustmentHistory().locator("ion-item, li, article").first();
    await expect(latest).toContainText("Đối soát số dư thực tế");
    await expect(latest).toContainText(moneyPattern(15_000_000));
    await expect(latest).toContainText(moneyPattern(14_880_000));
    await expect(latest).toContainText(/\d{2}\/\d{2}\/\d{4}\s+\d{2}:\d{2}/);
    await ui.openDetail(a1.accountId);
    await expect(page.getByText(moneyPattern(14_880_000)).first()).toBeVisible();
    await ui.openList();
    await expect(ui.card(ui.activeGroup(), a1.bankName)).toContainText(moneyPattern(14_880_000));
    expect(await balanceOf(api, session.token, a1.accountId)).toBe(14_880_000);
  });

  test("ACC-UI-TC-048 – Confirming several times creates one adjustment", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    await ui.openAdjust(accounts[0]!.accountId);
    await ui.targetBalanceField().fill("14000000");
    await ui.button(/^(kiểm tra điều chỉnh|xác nhận)/i).click();
    const confirm = page.getByRole("button", { name: /^xác nhận( điều chỉnh)?$/i }).filter({ visible: true }).first();
    await Promise.all([0, 1, 2].map(() => confirm.click({ force: true, timeout: 2_000 }).catch(() => undefined)));
    await page.waitForLoadState("networkidle");
    expect((await adjustmentsOf(api, session.token, accounts[0]!.accountId)).items).toHaveLength(1);
    await expect(page.getByText(/phải khác số dư hiện tại/i)).toHaveCount(0);
  });

  test("ACC-UI-TC-049 – Adjustment history newest first", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const id = accounts[0]!.accountId;
    for (const target of [14_000_000, 13_000_000, 13_500_000]) await adjust(api, session.token, id, target);
    await ui.openAdjust(id);
    const rows = ui.adjustmentHistory().locator("ion-item, li, article");
    await expect(rows).toHaveCount(3);
    await expect(rows.nth(0)).toContainText(moneyPattern(13_500_000));
    await expect(rows.nth(1)).toContainText(moneyPattern(13_000_000));
    await expect(rows.nth(2)).toContainText(moneyPattern(14_000_000));
    await expect(rows.nth(2)).toContainText(moneyPattern(15_000_000));
  });

  test("ACC-UI-TC-050 – Adjustment without a reason", async ({ page, request }) => {
    const { ui, accounts } = await setup(page, request);
    await ui.openAdjust(accounts[0]!.accountId);
    const created = page.waitForResponse(isApiCall("POST", /\/adjustments$/));
    await ui.adjust("14000000");
    expect((await created).status()).toBe(201);
    await ui.openAdjust(accounts[0]!.accountId);
    await expect(ui.adjustmentHistory().locator("ion-item, li, article").first()).not.toContainText(/null|undefined/i);
  });

  test("ACC-UI-TC-051 – Target balance 19 digits and zero (ACC-OPEN-003)", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const id = accounts[0]!.accountId;
    for (const value of [MONEY.nineteenDigits, "0"]) {
      await ui.openAdjust(id);
      const created = page.waitForResponse(isApiCall("POST", /\/adjustments$/));
      await ui.adjust(value);
      const response = await created;
      expect(response.status(), await response.text()).toBe(201);
      await ui.openAdjust(id);
      await expect(page.getByText(moneyPattern(value)).first()).toBeVisible();
    }
    expect(await balanceOf(api, session.token, id)).toBe(0);
  });

  test("ACC-UI-TC-052 – Account deleted in another session while adjusting", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const id = accounts[0]!.accountId;
    await ui.openAdjust(id);
    await softDelete(api, session.token, id);
    const created = page.waitForResponse(isApiCall("POST", /\/adjustments$/));
    await ui.adjust("14000000");
    const response = await created;
    expect(response.status()).toBe(409);
    expect((await response.json()).errorCode).toBe("ACCOUNT_NOT_ACTIVE");
    await expect(page.getByText(/chỉ tài khoản đang hoạt động|không (thể|hoạt động)/i).first()).toBeVisible();
    expect(await balanceOf(api, session.token, id)).toBe(15_000_000);
  });

  // ---------------- ACC-SCR-07 Restore ----------------

  /** U1 with one DELETED account, list screen open. */
  async function restoreFixture(page: Page, request: APIRequestContext) {
    const ctx = await setup(page, request, [{}, {}]);
    const d1 = ctx.accounts[1]!;
    await softDelete(ctx.api, ctx.session.token, d1.accountId);
    await ctx.ui.openList();
    return { ...ctx, d1 };
  }

  async function openRestorePopup(ui: AccountPage, bankName: string) {
    await ui.card(ui.deletedGroup(), bankName).click();
    await expect(ui.dialog()).toBeVisible();
  }

  test("ACC-UI-TC-053 – Restore confirmation popup", async ({ page, request }) => {
    const { ui, d1 } = await restoreFixture(page, request);
    await openRestorePopup(ui, d1.bankName);
    await expect(ui.dialog()).toContainText(/hoạt động/i);
    await expect(ui.dialog()).toContainText(/giao dịch mới/i);
    await expect(ui.dialog().getByRole("button", { name: /^hủy$/i })).toBeVisible();
    await expect(ui.dialog().getByRole("button", { name: /^(xác nhận|khôi phục)$/i })).toBeVisible();
  });

  test("ACC-UI-TC-054 – Cancel restore", async ({ page, request }) => {
    const { ui, api, session, d1 } = await restoreFixture(page, request);
    const restores = track(page, "POST", /\/restore$/);
    await openRestorePopup(ui, d1.bankName);
    await ui.dialog().getByRole("button", { name: /^hủy$/i }).click();
    await expect(ui.dialog()).toBeHidden();
    await expect(ui.card(ui.deletedGroup(), d1.bankName)).toBeVisible();
    expect(restores).toHaveLength(0);
    expect((await getDetail(api, session.token, d1.accountId)).status).toBe("DELETED");
  });

  test("ACC-UI-TC-055 – Confirm restore", async ({ page, request }) => {
    const { ui, api, session, d1 } = await restoreFixture(page, request);
    const before = await getDetail(api, session.token, d1.accountId);
    await openRestorePopup(ui, d1.bankName);
    const restored = page.waitForResponse(isApiCall("POST", /\/restore$/));
    await ui.dialog().getByRole("button", { name: /^(xác nhận|khôi phục)$/i }).click();
    expect((await restored).status()).toBe(204);
    await expect(ui.card(ui.activeGroup(), d1.bankName)).toContainText(/đang hoạt động/i);
    await ui.expectGroupCount(ui.activeGroup(), 2);
    await ui.expectGroupCount(ui.deletedGroup(), 0);
    await ui.openDetail(d1.accountId);
    await expect(page.getByText(d1.bankName, { exact: true })).toBeVisible();
    await expect(page.getByText(d1.accountNumber!, { exact: true })).toBeVisible();
    await expect(page.getByText(moneyPattern(before.currentBalance)).first()).toBeVisible();
    await expect(page.getByText(vnDisplayDate(before.createdAt), { exact: true })).toBeVisible();
  });

  test("ACC-UI-TC-056 – Restore fails because another session already restored it", async ({ page, request }) => {
    const { ui, api, session, d1 } = await restoreFixture(page, request);
    expect((await api.restoreAccount(session.token, d1.accountId)).status()).toBe(204);
    await openRestorePopup(ui, d1.bankName);
    const restored = page.waitForResponse(isApiCall("POST", /\/restore$/));
    await ui.dialog().getByRole("button", { name: /^(xác nhận|khôi phục)$/i }).click();
    const response = await restored;
    expect(response.status()).toBe(404);
    expect((await response.json()).errorCode).toBe("ACCOUNT_RESTORE_FAILED");
    await ui.expectToast(/khôi phục tài khoản thất bại/i);
    await expect(ui.card(ui.activeGroup(), d1.bankName)).toBeVisible();
  });

  // ---------------- Access control ----------------

  test("ACC-UI-TC-057 – Account screens require a session", async ({ page, request }) => {
    const api = new AccountApi(request);
    const owner = await newSession(request, "ui.acc");
    const a1 = await createAccount(api, owner.token);
    for (const route of [ACCOUNT_ROUTES.list, ACCOUNT_ROUTES.detail(a1.accountId)]) {
      await new AccountPage(page).auth.openLogin(); // passes the ngrok interstitial in this fresh context
      await page.goto(route);
      await expect(page).toHaveURL(/dang-nhap|login/i);
      await expect(page.getByText(a1.bankName)).toHaveCount(0);
    }
  });

  test("ACC-UI-TC-058 – Detail route of another user's account", async ({ page, request }) => {
    const { ui, api } = await setup(page, request, []);
    const u2 = await newSession(request, "ui.acc");
    const b1 = await createAccount(api, u2.token);
    await ui.goto(ACCOUNT_ROUTES.detail(b1.accountId));
    await expect(page.getByText(/không tìm thấy tài khoản/i).or(ui.heading(/^tài khoản$/i)).first()).toBeVisible();
    await expect(page.getByText(b1.bankName)).toHaveCount(0);
    await expect(page.getByText(b1.accountNumber!)).toHaveCount(0);
  });

  // ---------------- ACC-SCR-08 Delete (ACC-08, v0.2) ----------------

  async function openDeletePopup(ui: AccountPage, accountId: string) {
    await ui.openDetail(accountId);
    await ui.deleteButton().click();
    await expect(ui.dialog()).toContainText("Xóa tài khoản?");
  }

  test("ACC-UI-TC-059 – Cancel delete", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const deletes = track(page, "DELETE", ACCOUNT_PATH);
    await openDeletePopup(ui, accounts[0]!.accountId);
    await ui.dialog().getByRole("button", { name: /^hủy$/i }).click();
    await expect(ui.dialog()).toBeHidden();
    await expect(page).toHaveURL(new RegExp(`${ACCOUNT_ROUTES.detail(accounts[0]!.accountId)}$`));
    await expect(page.getByText(/đang hoạt động/i).first()).toBeVisible();
    expect(deletes).toHaveLength(0);
    expect((await getDetail(api, session.token, accounts[0]!.accountId)).status).toBe("ACTIVE");
  });

  test("ACC-UI-TC-060 – Confirm delete", async ({ page, request }) => {
    const { ui, accounts } = await setup(page, request, [{}, {}]);
    const a1 = accounts[0]!;
    await openDeletePopup(ui, a1.accountId);
    const deleted = page.waitForResponse(isApiCall("DELETE", ACCOUNT_PATH));
    await ui.dialog().getByRole("button", { name: /^xóa$/i }).click();
    expect((await deleted).status()).toBe(204);
    await expect(page).toHaveURL(new RegExp(`${ACCOUNT_ROUTES.list}$`));
    await expect(page.locator("ion-toast").first()).toBeVisible(); // wording not decided (ACC-OPEN-011)
    await expect(ui.card(ui.deletedGroup(), a1.bankName)).toContainText(/đã xóa/i);
    await ui.expectGroupCount(ui.activeGroup(), 1);
    await ui.expectGroupCount(ui.deletedGroup(), 1);
  });

  test("ACC-UI-TC-061 – Delete an account that has balance and history", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const a1 = accounts[0]!;
    await adjust(api, session.token, a1.accountId, 14_100_000);
    const { expense } = await categories(api, session.token);
    await addTransaction(api, session.token, { accountId: a1.accountId, categoryId: expense, amount: 100_000 });
    await openDeletePopup(ui, a1.accountId);
    const deleted = page.waitForResponse(isApiCall("DELETE", ACCOUNT_PATH));
    await ui.dialog().getByRole("button", { name: /^xóa$/i }).click();
    expect((await deleted).status()).toBe(204);
    const card = ui.card(ui.deletedGroup(), a1.bankName);
    await expect(card).toContainText(a1.accountNumber!);
    await expect(card).toContainText(moneyPattern(14_000_000));
  });

  test("ACC-UI-TC-062 – Tapping Delete several times", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const deletes = track(page, "DELETE", ACCOUNT_PATH);
    await openDeletePopup(ui, accounts[0]!.accountId);
    const confirm = ui.dialog().getByRole("button", { name: /^xóa$/i });
    await Promise.all([0, 1, 2].map(() => confirm.click({ force: true, timeout: 2_000 }).catch(() => undefined)));
    await page.waitForLoadState("networkidle");
    expect(deletes.length).toBeLessThanOrEqual(1);
    expect((await listAll(api, session.token)).summary.deletedCount).toBe(1);
    await expect(page.locator("ion-toast").filter({ hasText: /không|lỗi/i })).toHaveCount(0);
  });

  test("ACC-UI-TC-063 – Deleting an account already deleted elsewhere", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request);
    const id = accounts[0]!.accountId;
    await ui.openDetail(id);
    await softDelete(api, session.token, id);
    await ui.deleteButton().click();
    const deleted = page.waitForResponse(isApiCall("DELETE", ACCOUNT_PATH));
    await ui.dialog().getByRole("button", { name: /^xóa$/i }).click();
    const response = await deleted;
    expect(response.status()).toBe(409);
    expect((await response.json()).errorCode).toBe("ACCOUNT_NOT_ACTIVE");
    await expect(page.locator("ion-toast").first()).toBeVisible();
    await expect(page.getByText(/đã xóa/i).first()).toBeVisible();
  });

  test("ACC-UI-TC-064 – A deleted account cannot be chosen for a new transaction", async ({ page, request }) => {
    const { ui, api, session, accounts } = await setup(page, request, [{}, {}]);
    const [a1, d1] = [accounts[0]!, accounts[1]!];
    await softDelete(api, session.token, d1.accountId);
    await categories(api, session.token);
    const accountOptions = page.waitForResponse(isApiCall("GET", ACCOUNTS_PATH));
    await ui.goto(ACCOUNT_ROUTES.createTransaction);
    await accountOptions;
    const picker = page.getByLabel(/^tài khoản/i).filter({ visible: true }).first();
    await picker.click();
    await expect(page.getByText(a1.bankName).filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText(d1.bankName).filter({ visible: true })).toHaveCount(0);
    await page.keyboard.press("Escape");
    expect((await (await api.listAccountTransactions(session.token, d1.accountId)).json()).items ?? []).toHaveLength(0);
  });
});

