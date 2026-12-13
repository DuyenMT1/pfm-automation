import { expect, type Locator, type Page, type Response } from "@playwright/test";
import { AuthenticationPage } from "../authentication/authentication.page.js";

/**
 * Account screens of the Mobile Web app (Angular + Ionic). Routes and labels were read from the
 * SIT build (assets/i18n/vi.json) on 2026-12-07; regexes also accept the URD/English wording.
 * Ionic keeps visited pages in the DOM, so field lookups only match visible elements.
 */
export const ACCOUNT_ROUTES = {
  list: "/tai-khoan",
  create: "/tai-khoan/them",
  detail: (id: string) => `/tai-khoan/${id}`,
  edit: (id: string) => `/tai-khoan/${id}/chinh-sua`,
  adjust: (id: string) => `/tai-khoan/${id}/dieu-chinh-so-du`,
  history: (id: string) => `/tai-khoan/${id}/giao-dich`,
  createTransaction: "/giao-dich/them",
} as const;

/** Matches an API call by method and path (query string ignored). */
export function isApiCall(method: string, path: RegExp) {
  return (response: Response) =>
    response.request().method() === method && path.test(new URL(response.url()).pathname);
}

export class AccountPage {
  readonly auth: AuthenticationPage;

  constructor(readonly page: Page) {
    this.auth = new AuthenticationPage(page);
  }

  // ---- Navigation ----

  async login(email: string, password: string): Promise<void> {
    await this.auth.login(email, password);
    await this.auth.expectDashboard();
  }

  async goto(path: string): Promise<void> {
    await this.page.goto(path);
  }

  async openList(): Promise<void> {
    await this.goto(ACCOUNT_ROUTES.list);
    await expect(this.heading(/^tài khoản$/i)).toBeVisible();
  }

  async openCreate(): Promise<void> {
    await this.openList();
    await this.addAccountButton().click();
    await expect(this.field(/^tên tài khoản/i)).toBeVisible();
  }

  async openDetail(accountId: string): Promise<void> {
    await this.goto(ACCOUNT_ROUTES.detail(accountId));
    await expect(this.heading(/^chi tiết tài khoản$/i)).toBeVisible();
  }

  async openEdit(accountId: string): Promise<void> {
    await this.goto(ACCOUNT_ROUTES.edit(accountId));
    await expect(this.field(/^tên tài khoản/i)).toHaveValue(/.+/);
  }

  async openAdjust(accountId: string): Promise<void> {
    await this.goto(ACCOUNT_ROUTES.adjust(accountId));
    await expect(this.targetBalanceField()).toBeVisible();
  }

  async openHistory(accountId: string): Promise<void> {
    await this.goto(ACCOUNT_ROUTES.history(accountId));
    await expect(this.heading(/^lịch sử giao dịch$/i)).toBeVisible();
  }

  // ---- Generic locators ----

  heading(name: RegExp): Locator {
    return this.page.getByRole("heading", { name }).filter({ visible: true }).first();
  }

  field(label: RegExp): Locator {
    return this.page.getByLabel(label).filter({ visible: true }).first();
  }

  button(name: RegExp): Locator {
    return this.page.getByRole("button", { name }).filter({ visible: true }).first();
  }

  /** ion-alert renders role="alertdialog"; fall back to any visible dialog. */
  dialog(): Locator {
    return this.page.getByRole("alertdialog").or(this.page.getByRole("dialog")).filter({ visible: true }).first();
  }

  async expectToast(message: string | RegExp): Promise<void> {
    await expect(this.page.locator("ion-toast").filter({ hasText: message }).first()).toBeVisible();
  }

  /** Inline error (ion-note / helper text) rendered for a field. */
  fieldError(message: RegExp): Locator {
    return this.page.getByText(message).filter({ visible: true }).first();
  }

  // ---- List (ACC-SCR-01) ----

  addAccountButton(): Locator {
    return this.page.getByRole("link", { name: /thêm tài khoản/i }).or(this.button(/thêm tài khoản/i)).filter({ visible: true }).first();
  }

  /** URD/BA wording: "Tài khoản đang hoạt động"; SIT build shows "Tài khoản ACTIVE". */
  activeGroup(): Locator {
    return this.page.getByRole("region", { name: /tài khoản (đang hoạt động|active)/i }).filter({ visible: true });
  }

  /** URD/BA wording: "Tài khoản đã xóa"; SIT build shows "Tài khoản DELETED". */
  deletedGroup(): Locator {
    return this.page.getByRole("region", { name: /tài khoản (đã xóa|deleted)/i }).filter({ visible: true });
  }

  groupTitle(group: Locator): Locator {
    return group.getByRole("heading").first();
  }

  async expectGroupCount(group: Locator, count: number): Promise<void> {
    await expect(group.locator(".account-list__count, [class*='count']").first()).toHaveText(new RegExp(`(^|\\D)${count}(\\D|$)`));
  }

  /** Card of an account in a group, identified by its unique bank name. */
  card(group: Locator, bankName: string): Locator {
    return group.locator("a, button, ion-card, [class*='card']").filter({ hasText: bankName }).first();
  }

  // ---- Create / Edit form (ACC-SCR-02 / 04) ----

  accountNameField(): Locator {
    return this.field(/^tên tài khoản/i);
  }

  bankNameField(): Locator {
    return this.field(/^(tên )?ngân hàng/i);
  }

  accountNumberField(): Locator {
    return this.field(/^số tài khoản/i);
  }

  initialBalanceField(): Locator {
    return this.field(/^số dư ban đầu/i);
  }

  async fillAccountForm(data: Partial<{ accountName: string; bankName: string; accountNumber: string; initialBalance: string }>): Promise<void> {
    if (data.accountName !== undefined) await this.accountNameField().fill(data.accountName);
    if (data.bankName !== undefined) await this.bankNameField().fill(data.bankName);
    if (data.accountNumber !== undefined) await this.accountNumberField().fill(data.accountNumber);
    if (data.initialBalance !== undefined) await this.initialBalanceField().fill(data.initialBalance);
  }

  createSubmit(): Locator {
    return this.button(/^(tạo tài khoản|đang tạo tài khoản)/i);
  }

  saveButton(): Locator {
    return this.button(/^(lưu thay đổi|đang lưu)/i);
  }

  cancelButton(): Locator {
    return this.button(/^hủy$/i);
  }

  // ---- Detail (ACC-SCR-03) ----

  detailAction(name: RegExp): Locator {
    return this.page.getByRole("link", { name }).or(this.page.getByRole("button", { name })).filter({ visible: true }).first();
  }

  deleteButton(): Locator {
    return this.button(/^xóa tài khoản$/i);
  }

  // ---- Adjustment (ACC-SCR-06) ----

  /** URD: "Số dư muốn điều chỉnh"; SIT build: "Số dư thực tế". */
  targetBalanceField(): Locator {
    return this.field(/số dư (thực tế|muốn điều chỉnh)/i);
  }

  reasonField(): Locator {
    return this.field(/lý do/i);
  }

  /**
   * URD shows one "Xác nhận" CTA; the SIT build reviews first ("Kiểm tra điều chỉnh") and then
   * confirms in a dialog ("Xác nhận điều chỉnh"). Handles both.
   */
  async submitAdjustment(): Promise<void> {
    await this.button(/^(kiểm tra điều chỉnh|xác nhận)/i).click();
    const confirm = this.page.getByRole("button", { name: /^xác nhận điều chỉnh$/i }).filter({ visible: true });
    if (await confirm.first().isVisible().catch(() => false)) await confirm.first().click();
  }

  async adjust(target: string, reason?: string): Promise<void> {
    await this.targetBalanceField().fill(target);
    if (reason !== undefined) await this.reasonField().fill(reason);
    await this.submitAdjustment();
  }

  adjustmentHistory(): Locator {
    return this.page.getByRole("region", { name: /lịch sử điều chỉnh/i }).filter({ visible: true }).first();
  }

  // ---- History (ACC-SCR-05) ----

  fromDateField(): Locator {
    return this.field(/^từ ngày/i);
  }

  toDateField(): Locator {
    return this.field(/^đến ngày/i);
  }

  historyRegion(): Locator {
    return this.page.getByRole("region", { name: /lịch sử (biến động|giao dịch)/i }).filter({ visible: true }).first();
  }
}
