import { expect, type Locator, type Page } from "@playwright/test";

export class AuthenticationPage {
  constructor(private readonly page: Page) {}

  private field(pattern: RegExp): Locator {
    return this.page.getByLabel(pattern);
  }

  async openLogin(): Promise<void> {
    await this.page.goto(process.env.AUTH_LOGIN_PATH ?? "/login");
  }

  async openRegistration(): Promise<void> {
    await this.openLogin();
    await this.page.getByRole("link", { name: /đăng ký|tạo tài khoản/i }).click();
  }

  async openForgotPassword(): Promise<void> {
    await this.openLogin();
    await this.page.getByRole("link", { name: /quên mật khẩu/i }).click();
  }

  async openResetPassword(url = process.env.AUTH_RESET_URL): Promise<void> {
    if (!url) throw new Error("AUTH_RESET_URL is required for reset-password UI tests.");
    await this.page.goto(url);
  }

  async fillRegistration(data: { fullName: string; email: string; password: string; confirmPassword: string }): Promise<void> {
    await this.field(/họ và tên|full name/i).fill(data.fullName);
    await this.field(/email/i).fill(data.email);
    await this.field(/^password$|mật khẩu(?!.*xác nhận)/i).fill(data.password);
    await this.field(/confirm password|xác nhận.*mật khẩu|xác nhận password/i).fill(data.confirmPassword);
  }

  async submitRegistration(): Promise<void> {
    await this.page.getByRole("button", { name: /tạo tài khoản|đăng ký/i }).click();
  }

  async fillLogin(email: string, password: string): Promise<void> {
    await this.field(/email/i).fill(email);
    await this.field(/^password$|mật khẩu/i).fill(password);
  }

  async submitLogin(): Promise<void> {
    await this.page.getByRole("button", { name: /đăng nhập/i }).click();
  }

  async login(email: string, password: string): Promise<void> {
    await this.openLogin();
    await this.fillLogin(email, password);
    await this.submitLogin();
  }

  async submitForgotPassword(email: string): Promise<void> {
    await this.field(/email/i).fill(email);
    await this.page.getByRole("button", { name: /gửi yêu cầu/i }).click();
  }

  async fillResetPassword(password: string, confirmation: string): Promise<void> {
    await this.field(/password mới|mật khẩu mới/i).fill(password);
    await this.field(/confirm password|xác nhận.*(password|mật khẩu)/i).fill(confirmation);
  }

  async submitResetPassword(): Promise<void> {
    await this.page.getByRole("button", { name: /đặt lại mật khẩu/i }).click();
  }

  async openProfile(): Promise<void> {
    await this.page.getByRole("link", { name: /khác|hồ sơ|profile/i }).click();
  }

  async openLogoutDialog(): Promise<void> {
    await this.page.getByRole("button", { name: /đăng xuất/i }).click();
  }

  async confirmLogout(): Promise<void> {
    await this.page.getByRole("dialog").getByRole("button", { name: /đăng xuất/i }).click();
  }

  async cancelLogout(): Promise<void> {
    await this.page.getByRole("dialog").getByRole("button", { name: /hủy|cancel/i }).click();
  }

  async expectToast(message: string): Promise<void> {
    await expect(this.page.getByText(message, { exact: true })).toBeVisible();
  }
}
