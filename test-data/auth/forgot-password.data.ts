import { randomUUID } from "node:crypto";

export function createUnknownEmail(): string {
  return `unknown.${randomUUID()}@example.com`;
}

export const forgotPasswordExpectedMessage =
  "Nếu Email đã đăng ký, hướng dẫn đặt lại mật khẩu sẽ được gửi đến Email của bạn.";
