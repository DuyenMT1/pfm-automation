import { expect, type Locator, type Page } from "@playwright/test";

export class RegistrationPage {
  readonly page: Page;
  readonly heading: Locator;
  readonly fullNameInput: Locator;
  readonly emailInput: Locator;
  readonly passwordInput: Locator;
  readonly confirmPasswordInput: Locator;
  readonly submitButton: Locator;
  readonly loginLink: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole("heading", { name: "Tạo tài khoản", exact: true });
    this.fullNameInput = page.getByLabel("Họ và tên", { exact: true });
    this.emailInput = page.getByLabel("Email", { exact: true });
    this.passwordInput = page.getByLabel("Mật khẩu", { exact: true });
    this.confirmPasswordInput = page.getByLabel("Nhập lại mật khẩu", { exact: true });
    this.submitButton = page.getByRole("button", { name: "Tạo tài khoản", exact: true });
    this.loginLink = page.getByRole("link", { name: "Đăng nhập", exact: true });
  }

  async open(): Promise<void> {
    await this.page.goto("/dang-ky");
    await expect(this.heading).toBeVisible();
  }

  async togglePasswordVisibility(field: "password" | "confirmPassword"): Promise<void> {
    const input = field === "password" ? this.passwordInput : this.confirmPasswordInput;
    const fieldContainer = this.page.locator("ion-item").filter({ has: input });
    const toggle = fieldContainer.locator("ion-button");
    await expect(toggle).toHaveCount(1);
    await toggle.click();
  }
}
