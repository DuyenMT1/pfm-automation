import { randomUUID } from "node:crypto";
import { test, expect, type Page } from "@playwright/test";
import { AuthenticationPage } from "../../../pages/authentication/authentication.page.js";

const RESET_URL_OPEN = process.env.AUTH_RESET_URL_OPEN;
const RESET_URL_POLICY = process.env.AUTH_RESET_URL_POLICY;
const RESET_URL_MISMATCH = process.env.AUTH_RESET_URL_MISMATCH;
const RESET_URL_SUCCESS = process.env.AUTH_RESET_URL_SUCCESS;
const EXPIRED_RESET_URL = process.env.AUTH_EXPIRED_RESET_URL;
const RESET_PATH = process.env.AUTH_RESET_PATH ?? "/dat-lai-mat-khau";
const FORGOT_MESSAGE =
  "Nếu Email đã đăng ký, hướng dẫn đặt lại mật khẩu sẽ được gửi đến Email của bạn.";
const LOCK_MESSAGE = "Tài khoản đã bị tạm khóa. Vui lòng thử lại sau 15 phút.";

function registrationData(
  overrides: Partial<{
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
  }> = {},
) {
  return {
    fullName: "PFM Automation User",
    email: `ui.${randomUUID()}@example.com`,
    password: "Password1!",
    confirmPassword: "Password1!",
    ...overrides,
  };
}

type RegisteredUser = ReturnType<typeof registrationData>;

/**
 * Register a fresh synthetic user through the UI so each test owns its account
 * and needs no pre-created SIT credentials. Registration does not log the user in.
 */
async function registerUser(
  page: Page,
  overrides: Parameters<typeof registrationData>[0] = {},
): Promise<RegisteredUser> {
  const user = registrationData(overrides);
  const auth = new AuthenticationPage(page);
  await auth.openRegistration();
  await auth.fillRegistration(user);
  const registration = page.waitForResponse(
    (r) =>
      r.request().method() === "POST" && /\/auth\/registrations/.test(r.url()),
  );
  await auth.submitRegistration();
  expect(
    (await registration).status(),
    "precondition: register synthetic user",
  ).toBe(201);
  return user;
}

/** Use the configured reset link if provided, otherwise a link carrying a random (invalid) token. */
function resetLink(configured: string | undefined): string {
  return configured ?? `${RESET_PATH}?token=ui-${randomUUID()}`;
}

async function failLogin(
  auth: AuthenticationPage,
  email: string,
  times: number,
) {
  for (let i = 0; i < times; i++) {
    await auth.login(email, "WrongPassword1!");
    await auth.expectToast(
      /thông tin đăng nhập chưa chính xác|tài khoản đã bị tạm khóa/i,
    );
  }
}

test.describe("Authentication UI – Confluence UI Testcase Suite (Mobile Web)", () => {
  test.skip(
    process.env.RUN_AUTH_UI !== "true",
    "Set RUN_AUTH_UI=true after the Mobile Web environment and selectors are verified.",
  );
  test("AUTH-UI-TC-001 – Registration screen renders", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await expect(auth.field(/họ và tên|full name/i)).toBeVisible();
    await expect(auth.field(/email/i)).toBeVisible();
    await expect(auth.field(/^(password|mật khẩu)$/i)).toBeVisible();
    await expect(
      auth.field(
        /^(confirm password|nhập lại mật khẩu|xác nhận (mật khẩu|password))$/i,
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /tạo tài khoản|đăng ký/i }),
    ).toBeVisible();
  });

  test("AUTH-UI-TC-002 – All Registration fields are required", async ({
    page,
  }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await auth.submitRegistration();
    await expect(page.getByText("Vui lòng nhập Họ và tên")).toBeVisible();
    await expect(page.getByText("Vui lòng nhập Email")).toBeVisible();
    await expect(page.getByText("Vui lòng nhập mật khẩu")).toBeVisible();
    await expect(page.getByText("Vui lòng nhập lại mật khẩu")).toBeVisible();
  });

  test("AUTH-UI-TC-003 – Valid Full Name is accepted", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    const data = registrationData();
    await auth.openRegistration();
    await auth.fillRegistration(data);
    await auth.submitRegistration();
    await expect(page).toHaveURL(/dang-nhap/i);
  });

  test("AUTH-UI-TC-004 – Full Name over 255 characters is rejected", async ({
    page,
  }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await auth.fillRegistration(
      registrationData({ fullName: "A".repeat(256) }),
    );
    await auth.submitRegistration();
    await expect(
      page.getByText("Họ và tên không được vượt quá 255 ký tự"),
    ).toBeVisible();
  });

  test("AUTH-UI-TC-005 – Invalid Email format", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await auth.fillRegistration(registrationData({ email: "abc@" }));
    await auth.submitRegistration();
    await expect(page.getByText("Email không đúng định dạng")).toBeVisible();
  });

  test("AUTH-UI-TC-006 – Email exceeds 254 characters", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    const email = `${"a".repeat(243)}@example.com`;
    await auth.openRegistration();
    await auth.fillRegistration(registrationData({ email }));
    await auth.submitRegistration();
    await expect(
      page.getByText("Email không được vượt quá 254 ký tự"),
    ).toBeVisible();
  });

  test("AUTH-UI-TC-007 – Duplicate Email", async ({ page }) => {
    // Self-contained: register a fresh synthetic user first, then reuse its Email.
    const existing = await registerUser(page);
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await auth.fillRegistration(registrationData({ email: existing.email }));
    await auth.submitRegistration();
    await auth.expectToast("Email này đã được đăng ký");
  });

  test("AUTH-UI-TC-008 – Password missing uppercase", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await auth.fillRegistration(
      registrationData({
        password: "password1!",
        confirmPassword: "password1!",
      }),
    );
    await auth.submitRegistration();
    await expect(
      page.getByText(
        "Mật khẩu cần có chữ hoa, chữ thường, chữ số và ký tự đặc biệt.",
      ),
    ).toBeVisible();
  });

  test("AUTH-UI-TC-009 – Password below 8 characters", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await auth.fillRegistration(
      registrationData({ password: "Aa1!123", confirmPassword: "Aa1!123" }),
    );
    await auth.submitRegistration();
    await expect(
      page.getByText("Mật khẩu phải có từ 8 đến 64 ký tự."),
    ).toBeVisible();
  });

  test("AUTH-UI-TC-010 – Password exceeds 64 characters", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    const password = `Aa1!${"a".repeat(61)}`;
    await auth.openRegistration();
    await auth.fillRegistration(
      registrationData({ password, confirmPassword: password }),
    );
    await auth.submitRegistration();
    await expect(
      page.getByText("Mật khẩu phải có từ 8 đến 64 ký tự."),
    ).toBeVisible();
  });

  test("AUTH-UI-TC-011 – Confirm Password mismatch", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await auth.fillRegistration(
      registrationData({ confirmPassword: "DifferentPassword1!" }),
    );
    await auth.submitRegistration();
    await expect(page.getByText("Mật khẩu xác nhận không khớp")).toBeVisible();
  });

  test("AUTH-UI-TC-012 – Password show/hide toggle", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    const password = auth.field(/^(password|mật khẩu)$/i);
    await password.fill("Password1!");
    await expect(password).toHaveAttribute("type", "password");
    // Password and Confirm Password each have a toggle: use the one in the Password row.
    const passwordRow = page.locator("ion-item").filter({ has: password });
    await passwordRow
      .getByRole("button", {
        name: /hiển thị password|hiện mật khẩu|show password/i,
      })
      .click();
    await expect(password).toHaveAttribute("type", "text");
    await passwordRow
      .getByRole("button", { name: /ẩn password|ẩn mật khẩu|hide password/i })
      .click();
    await expect(password).toHaveAttribute("type", "password");
    await expect(password).toHaveValue("Password1!");
  });

  test("AUTH-UI-TC-013 – Registration does not auto-login", async ({
    page,
  }) => {
    const auth = new AuthenticationPage(page);
    const data = registrationData();
    await auth.openRegistration();
    await auth.fillRegistration(data);
    await auth.submitRegistration();
    await expect(page).toHaveURL(/dang-nhap|login/i);
    // Wait for the Ionic transition back to Login to finish before typing.
    await expect(
      page.getByRole("heading", { level: 1, name: /^tạo tài khoản$/i }),
    ).toBeHidden();
    await auth.fillLogin(data.email, data.password);
    await auth.submitLogin();
    await auth.expectDashboard();
  });

  test("AUTH-UI-TC-014 – Login screen renders", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openLogin();
    await expect(auth.field(/email/i)).toBeVisible();
    await expect(auth.field(/^(password|mật khẩu)$/i)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /đăng nhập/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /quên mật khẩu/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("link", { name: /đăng ký|tạo tài khoản/i }),
    ).toBeVisible();
    await expect(page.getByText(/remember me/i)).toHaveCount(0);
  });

  test("AUTH-UI-TC-015 – Login fields are required", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openLogin();
    await auth.submitLogin();
    await expect(page.getByText("Vui lòng nhập Email")).toBeVisible();
    await expect(page.getByText("Vui lòng nhập Password")).toBeVisible();
  });

  test("AUTH-UI-TC-016 – Login invalid Email format", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openLogin();
    await auth.fillLogin("abc@", "Password1!");
    await auth.submitLogin();
    await expect(page.getByText("Email không đúng định dạng")).toBeVisible();
  });

  test("AUTH-UI-TC-017 – Login with valid credentials", async ({ page }) => {
    const user = await registerUser(page);
    const auth = new AuthenticationPage(page);
    await auth.login(user.email, user.password);
    await auth.expectDashboard();
  });

  test("AUTH-UI-TC-018 – Login with unknown Email", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.login(`unknown.${randomUUID()}@example.com`, "Password1!");
    await auth.expectToast("Thông tin đăng nhập chưa chính xác.");
  });

  test("AUTH-UI-TC-019 – Login with incorrect Password", async ({ page }) => {
    const user = await registerUser(page);
    const auth = new AuthenticationPage(page);
    await auth.login(user.email, "WrongPassword1!");
    await auth.expectToast("Thông tin đăng nhập chưa chính xác.");
  });

  test("AUTH-UI-TC-020 – Email is trimmed and case-insensitive", async ({
    page,
  }) => {
    const user = await registerUser(page);
    const auth = new AuthenticationPage(page);
    await auth.login(` ${user.email.toUpperCase()} `, user.password);
    await auth.expectDashboard();
  });

  test("AUTH-UI-TC-021 – Password is not trimmed", async ({ page }) => {
    // Leading/trailing spaces are part of the Password and must not be trimmed.
    const user = await registerUser(page, {
      password: " Password1! ",
      confirmPassword: " Password1! ",
    });
    const auth = new AuthenticationPage(page);
    await auth.login(user.email, user.password);
    await auth.expectDashboard();
  });

  test("AUTH-UI-TC-022 – Account locks after five consecutive failures", async ({
    page,
  }) => {
    // Registration plus five failed logins takes longer than the default timeout.
    test.setTimeout(90_000);
    const user = await registerUser(page);
    const auth = new AuthenticationPage(page);
    await failLogin(auth, user.email, 4);
    await auth.login(user.email, "WrongPassword1!");
    await auth.expectToast(LOCK_MESSAGE);
  });

  test("AUTH-UI-TC-023 – Correct Password is rejected while account is locked", async ({
    page,
  }) => {
    // Registration plus five failed logins takes longer than the default timeout.
    test.setTimeout(90_000);
    const user = await registerUser(page);
    const auth = new AuthenticationPage(page);
    await failLogin(auth, user.email, 5);
    await auth.login(user.email, user.password);
    await auth.expectToast(LOCK_MESSAGE);
  });

  test("AUTH-UI-TC-024 – Forgot Password screen renders", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openForgotPassword();
    await expect(page.getByText("Quên mật khẩu")).toBeVisible();
    await expect(page.getByText(/nhập email đã đăng ký/i)).toBeVisible();
    await expect(auth.field(/email/i)).toBeVisible();
    await expect(
      page.getByRole("button", { name: /gửi yêu cầu/i }),
    ).toBeVisible();
  });

  test("AUTH-UI-TC-025 – Forgot Password required and format validation", async ({
    page,
  }) => {
    const auth = new AuthenticationPage(page);
    await auth.openForgotPassword();
    await page.getByRole("button", { name: /gửi yêu cầu/i }).click();
    await expect(page.getByText("Vui lòng nhập Email")).toBeVisible();
    await auth.field(/email/i).fill("abc@");
    await page.getByRole("button", { name: /gửi yêu cầu/i }).click();
    await expect(page.getByText("Email không đúng định dạng")).toBeVisible();
  });

  test("AUTH-UI-TC-026 – Forgot Password response for existing Email", async ({
    page,
  }) => {
    const user = await registerUser(page);
    const auth = new AuthenticationPage(page);
    await auth.openForgotPassword();
    await auth.submitForgotPassword(user.email);
    await auth.expectToast(FORGOT_MESSAGE);
  });

  test("AUTH-UI-TC-027 – Forgot Password response for unknown Email", async ({
    page,
  }) => {
    const auth = new AuthenticationPage(page);
    await auth.openForgotPassword();
    await auth.submitForgotPassword(`unknown.${randomUUID()}@example.com`);
    await auth.expectToast(FORGOT_MESSAGE);
  });

  test("AUTH-UI-TC-028 – Reset Password screen opens from valid link", async ({
    page,
  }) => {
    const auth = new AuthenticationPage(page);
    await auth.openResetPassword(resetLink(RESET_URL_OPEN));
    await expect(auth.field(/password mới|mật khẩu mới/i)).toBeVisible();
    await expect(
      auth.field(
        /confirm password|nhập lại (mật khẩu|password)|xác nhận.*(password|mật khẩu)/i,
      ),
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: /đặt lại mật khẩu/i }),
    ).toBeVisible();
  });

  test("AUTH-UI-TC-029 – Reset Password policy validation", async ({
    page,
  }) => {
    const auth = new AuthenticationPage(page);
    await auth.openResetPassword(resetLink(RESET_URL_POLICY));
    await auth.fillResetPassword("weak", "weak");
    await auth.submitResetPassword();
    await expect(page.getByText("Password chưa đáp ứng yêu cầu")).toBeVisible();
  });

  test("AUTH-UI-TC-030 – Reset Password confirmation mismatch", async ({
    page,
  }) => {
    const auth = new AuthenticationPage(page);
    await auth.openResetPassword(resetLink(RESET_URL_MISMATCH));
    await auth.fillResetPassword("NewPassword1!", "DifferentPassword1!");
    await auth.submitResetPassword();
    await expect(page.getByText("Mật khẩu xác nhận không khớp")).toBeVisible();
  });

  test("AUTH-UI-TC-031 – Expired or invalid reset link", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openResetPassword(resetLink(EXPIRED_RESET_URL));
    // The app validates the link when the form is submitted.
    await auth.fillResetPassword("NewPassword1!", "NewPassword1!");
    await auth.submitResetPassword();
    await expect(
      page.getByText(
        "Liên kết đặt lại mật khẩu đã hết hạn hoặc không hợp lệ. Vui lòng gửi yêu cầu đặt lại mật khẩu mới.",
      ),
    ).toBeVisible();
  });

  test("AUTH-UI-TC-032 – Reset Password success", async ({ page }) => {
    test.skip(
      !RESET_URL_SUCCESS,
      "Set AUTH_RESET_URL_SUCCESS using the approved test mailbox integration.",
    );
    const auth = new AuthenticationPage(page);
    await auth.openResetPassword(RESET_URL_SUCCESS);
    await auth.fillResetPassword("NewPassword1!", "NewPassword1!");
    await auth.submitResetPassword();
    await auth.expectToast("Mật khẩu đã được đặt lại thành công");
    await expect(page).toHaveURL(/dang-nhap|login/i);
  });

  test("AUTH-UI-TC-033 – Profile is read-only and displays current user", async ({
    page,
  }) => {
    const user = await registerUser(page);
    const auth = new AuthenticationPage(page);
    await auth.login(user.email, user.password);
    await auth.openProfile();
    await expect(page.getByText(user.email, { exact: true })).toBeVisible();
    await expect(page.getByText(user.fullName, { exact: true })).toBeVisible();
    await expect(
      page.getByRole("button", { name: /đăng xuất/i }),
    ).toBeVisible();
    await expect(
      page
        .getByRole("navigation")
        .getByText(/tổng quan|giao dịch|ngân sách|khác/i)
        .first(),
    ).toBeVisible();
  });

  test("AUTH-UI-TC-034 – Logout confirmation dialog", async ({ page }) => {
    const user = await registerUser(page);
    const auth = new AuthenticationPage(page);
    await auth.login(user.email, user.password);
    await auth.openProfile();
    await auth.openLogoutDialog();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(
      page.getByRole("dialog").getByText("Bạn có chắc chắn muốn đăng xuất?"),
    ).toBeVisible();
    await expect(
      page.getByRole("dialog").getByRole("button", { name: /hủy/i }),
    ).toBeVisible();
    await expect(
      page.getByRole("dialog").getByRole("button", { name: /đăng xuất/i }),
    ).toBeVisible();
  });

  test("AUTH-UI-TC-035 – Cancel Logout preserves session", async ({ page }) => {
    const user = await registerUser(page);
    const auth = new AuthenticationPage(page);
    await auth.login(user.email, user.password);
    await auth.openProfile();
    await auth.openLogoutDialog();
    await auth.cancelLogout();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByText(user.email, { exact: true })).toBeVisible();
  });

  test("AUTH-UI-TC-036 – Confirm Logout revokes current session", async ({
    page,
  }) => {
    const user = await registerUser(page);
    const auth = new AuthenticationPage(page);
    await auth.login(user.email, user.password);
    await auth.openProfile();
    await auth.openLogoutDialog();
    await auth.confirmLogout();
    await expect(page).toHaveURL(/dang-nhap|login/i);
    // The protected area must not be reachable with the revoked session.
    await page.goto("/");
    await auth.expectLoginScreen();
  });

  // ---- Added in Confluence v0.2 (gap analysis against URD-PFM-001 v14) ----

  test("AUTH-UI-TC-037 – Registration title and subtitle", async ({ page }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await expect(
      page.getByRole("heading", { level: 1, name: /^tạo tài khoản$/i }),
    ).toBeVisible();
    await expect(
      page.getByText("Bắt đầu hành trình quản lý tài chính cá nhân của bạn."),
    ).toBeVisible();
  });

  test("AUTH-UI-TC-038 – Full Name of exactly 255 characters is accepted", async ({
    page,
  }) => {
    // AUTH-OPEN-001: URD allows 255 characters; users.full_name is VARCHAR(150).
    await registerUser(page, { fullName: "A".repeat(255) });
    await new AuthenticationPage(page).expectLoginScreen();
  });

  test("AUTH-UI-TC-039 – Email of exactly 254 characters is accepted", async ({
    page,
  }) => {
    // 254 = 242-char local part + "@example.com" (12 chars).
    const local = `${randomUUID().replaceAll("-", "")}${"a".repeat(210)}`;
    expect(`${local}@example.com`).toHaveLength(254);
    await registerUser(page, { email: `${local}@example.com` });
    await new AuthenticationPage(page).expectLoginScreen();
  });

  for (const [label, password] of [
    ["8", "Aa1!aaaa"],
    ["64", `Aa1!${"a".repeat(60)}`],
  ] as const) {
    test(`AUTH-UI-TC-040 – Password of exactly ${label} characters is accepted`, async ({
      page,
    }) => {
      await registerUser(page, { password, confirmPassword: password });
      await new AuthenticationPage(page).expectLoginScreen();
    });
  }

  for (const [rule, password] of [
    ["lowercase", "PASSWORD1!"],
    ["digit", "Password!!"],
    ["special character", "Password12"],
  ] as const) {
    test(`AUTH-UI-TC-041 – Password missing ${rule} is rejected`, async ({
      page,
    }) => {
      const auth = new AuthenticationPage(page);
      await auth.openRegistration();
      await auth.fillRegistration(
        registrationData({ password, confirmPassword: password }),
      );
      await auth.submitRegistration();
      await expect(
        page.getByText(
          "Mật khẩu cần có chữ hoa, chữ thường, chữ số và ký tự đặc biệt.",
        ),
      ).toBeVisible();
    });
  }

  test("AUTH-UI-TC-042 – Duplicate Email is matched after trim and case-folding", async ({
    page,
  }) => {
    const existing = await registerUser(page);
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await auth.fillRegistration(
      registrationData({ email: `  ${existing.email.toUpperCase()}  ` }),
    );
    await auth.submitRegistration();
    await auth.expectToast("Email này đã được đăng ký");
  });

  test("AUTH-UI-TC-043 – Login links open Registration and Forgot Password", async ({
    page,
  }) => {
    const auth = new AuthenticationPage(page);
    await auth.openRegistration();
    await expect(
      page.getByRole("heading", { level: 1, name: /^tạo tài khoản$/i }),
    ).toBeVisible();
    await auth.openForgotPassword();
    await expect(
      page.getByRole("heading", { level: 1, name: /^quên mật khẩu$/i }),
    ).toBeVisible();
  });

  test("AUTH-UI-TC-044 – Login requires Password when Email is valid", async ({
    page,
  }) => {
    const auth = new AuthenticationPage(page);
    await auth.openLogin();
    let loginCalled = false;
    page.on("request", (r) => {
      if (r.method() === "POST" && /\/auth\/sessions/.test(r.url()))
        loginCalled = true;
    });
    await auth.field(/email/i).fill(`ui.${randomUUID()}@example.com`);
    await auth.submitLogin();
    await expect(page.getByText("Vui lòng nhập Password")).toBeVisible();
    expect(loginCalled, "no Login request for an invalid form").toBe(false);
  });

  test("AUTH-UI-TC-045 – Reset Password title and description", async ({
    page,
  }) => {
    const auth = new AuthenticationPage(page);
    await auth.openResetPassword(resetLink(RESET_URL_OPEN));
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: /^(reset password|đặt lại mật khẩu)$/i,
      }),
    ).toBeVisible();
    await expect(
      page.getByText("Tạo mật khẩu mới cho tài khoản của bạn."),
    ).toBeVisible();
  });

  test("AUTH-UI-TC-046 – Reset Password fields are required", async ({
    page,
  }) => {
    const auth = new AuthenticationPage(page);
    await auth.openResetPassword(resetLink(RESET_URL_POLICY));
    await auth.submitResetPassword();
    await expect(page.getByText("Vui lòng nhập Password")).toBeVisible();
    await expect(page.getByText("Vui lòng xác nhận Password")).toBeVisible();
  });

  test("AUTH-UI-TC-047 – Bottom Navigation shows four items", async ({
    page,
  }) => {
    const user = await registerUser(page);
    const auth = new AuthenticationPage(page);
    await auth.login(user.email, user.password);
    await auth.expectDashboard();
    for (const item of ["Tổng quan", "Giao dịch", "Ngân sách", "Khác"]) {
      await expect(
        page
          .getByRole("link", { name: new RegExp(`^${item}$`, "i") })
          .filter({ visible: true }),
      ).toBeVisible();
    }
  });

  test("AUTH-UI-TC-048 – Protected screen redirects to Login without a session", async ({
    page,
  }) => {
    const auth = new AuthenticationPage(page);
    await auth.openLogin();
    await page.goto("/");
    await auth.expectLoginScreen();
  });

  test("AUTH-UI-TC-049 – Browser Back after Logout does not restore the session", async ({
    page,
  }) => {
    const user = await registerUser(page);
    const auth = new AuthenticationPage(page);
    await auth.login(user.email, user.password);
    await auth.expectDashboard();
    await auth.openProfile();
    await auth.openLogoutDialog();
    await auth.confirmLogout();
    await auth.expectLoginScreen();
    await page.goBack();
    await page.reload();
    await auth.expectLoginScreen();
  });
});
