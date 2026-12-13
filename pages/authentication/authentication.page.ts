import { expect, type Locator, type Page } from "@playwright/test";

export class AuthenticationPage {
  constructor(private readonly page: Page) {}

  /**
   * Ionic keeps previously visited pages (e.g. Login) in the DOM, hidden, after navigating,
   * so a bare getByLabel matches the same field on several screens. Only match visible ones.
   */
  field(pattern: RegExp): Locator {
    return this.page.getByLabel(pattern).filter({ visible: true });
  }

  /** Click a link on the Login screen and wait until the Ionic page transition has finished. */
  private async leaveLoginVia(link: Locator): Promise<void> {
    const loginHeading = this.page.getByRole("heading", { level: 1, name: /^đăng nhập$/i });
    await link.click();
    await expect(loginHeading).toBeHidden();
  }

  /**
   * Navigate, then pass the ngrok free-tier interstitial ("You are about to visit…")
   * if it is shown. ngrok shows it once per browser context, so every fresh test hits it.
   */
  private async goto(url: string): Promise<void> {
    await this.page.goto(url);
    if (!/\.ngrok(-free)?\.(app|dev|io)$/.test(new URL(this.page.url()).hostname)) return;

    // The interstitial is rendered client-side after `load`, so wait for it explicitly.
    const visitSite = this.page.getByRole("button", { name: "Visit Site" });
    const shown = await visitSite
      .waitFor({ state: "visible", timeout: 5_000 })
      .then(() => true, () => false);
    if (shown) {
      await visitSite.click();
      await visitSite.waitFor({ state: "detached" });
    }
  }

  async openLogin(): Promise<void> {
    await this.goto(process.env.AUTH_LOGIN_PATH ?? "/login");
  }

  async openRegistration(): Promise<void> {
    await this.openLogin();
    await this.leaveLoginVia(this.page.getByRole("link", { name: /đăng ký|tạo tài khoản/i }));
  }

  async openForgotPassword(): Promise<void> {
    await this.openLogin();
    await this.leaveLoginVia(this.page.getByRole("link", { name: /quên mật khẩu|quên password/i }));
  }

  async openResetPassword(url = process.env.AUTH_RESET_URL): Promise<void> {
    if (!url) throw new Error("AUTH_RESET_URL is required for reset-password UI tests.");
    await this.goto(url);
  }

  async fillRegistration(data: { fullName: string; email: string; password: string; confirmPassword: string }): Promise<void> {
    await this.field(/họ và tên|full name/i).fill(data.fullName);
    await this.field(/email/i).fill(data.email);
    await this.field(/^(password|mật khẩu)$/i).fill(data.password);
    await this.field(/^(confirm password|nhập lại mật khẩu|xác nhận (mật khẩu|password))$/i).fill(data.confirmPassword);
  }

  async submitRegistration(): Promise<void> {
    await this.page.getByRole("button", { name: /tạo tài khoản|đăng ký/i }).click();
  }

  async fillLogin(email: string, password: string): Promise<void> {
    await this.field(/email/i).fill(email);
    await this.field(/^(password|mật khẩu)$/i).fill(password);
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
    await this.field(/confirm password|nhập lại (mật khẩu|password)|xác nhận.*(password|mật khẩu)/i).fill(confirmation);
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

  async expectToast(message: string | RegExp): Promise<void> {
    const text = typeof message === "string"
      ? this.page.getByText(message, { exact: true })
      : this.page.getByText(message);
    await expect(text.first()).toBeVisible();
  }

  /** On the Login screen (route "/dang-nhap"), after any Ionic page transition has finished. */
  async expectLoginScreen(): Promise<void> {
    await expect(this.page).toHaveURL(/dang-nhap|login/i);
    await expect(this.page.getByRole("heading", { level: 1, name: /^tạo tài khoản$/i })).toBeHidden();
    await expect(this.page.getByRole("heading", { level: 1, name: /^đăng nhập$/i })).toBeVisible();
  }

  /**
   * Successful login lands on the dashboard: route "/". Older builds show an h1 "Tổng quan";
   * the SIT build of 09/12 has no h1 and starts with the "Thu chi tháng" section, so accept either.
   */
  async expectDashboard(): Promise<void> {
    const titled = this.page.getByRole("heading", { level: 1, name: /^(tổng quan|dashboard)$/i });
    const sections = this.page.getByRole("heading", { level: 2, name: /thu chi tháng|monthly (income|cash)/i });
    await expect(titled.or(sections).first()).toBeVisible();
  }
}
