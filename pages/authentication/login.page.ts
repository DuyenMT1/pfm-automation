import { expect, type Locator, type Page } from "@playwright/test";

export class LoginPage {
  readonly page: Page;
  readonly panel: Locator;
  readonly heading: Locator;
  readonly emailInput: Locator;
  readonly passwordInput: Locator;
  readonly submitButton: Locator;
  readonly forgotPasswordLink: Locator;
  readonly registrationLink: Locator;

  constructor(page: Page) {
    this.page = page;
    this.heading = page.getByRole("heading", { name: "Đăng nhập", exact: true });
    this.panel = page.locator("section:visible").filter({ has: this.heading });
    this.emailInput = this.panel.getByLabel("Email", { exact: true });
    this.passwordInput = this.panel.getByLabel("Password", { exact: true });
    this.submitButton = this.panel.getByRole("button", { name: "Đăng nhập", exact: true });
    this.forgotPasswordLink = this.panel.getByRole("link", { name: "Quên Password?", exact: true });
    this.registrationLink = this.panel.getByRole("link", { name: "Tạo tài khoản", exact: true });
  }

  async open(): Promise<void> {
    await this.page.goto("/dang-nhap");
    await expect(this.heading).toBeVisible();
    await expect(this.panel).toBeVisible();
  }

  async togglePasswordVisibility(): Promise<void> {
    const field = this.panel.locator("ion-item").filter({ has: this.passwordInput });
    const toggle = field.locator("ion-button");
    await expect(toggle).toHaveCount(1);
    await toggle.click();
  }

  async login(email: string, password: string): Promise<void> {
    await this.emailInput.fill(email);
    await this.passwordInput.fill(password);
    await this.submitButton.click();
  }
}
