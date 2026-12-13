import { randomInt, randomUUID } from "node:crypto";
import type { CreateAccountRequest } from "../../types/account.types.js";

export const PASSWORD = "Password1!";

/** Unique per call so the Bank Name + Account Number duplicate rule never collides between runs. */
export function uniqueBankName(prefix = "QA Bank"): string {
  return `${prefix} ${randomUUID().slice(0, 8)}`;
}

/** "0" + 9 random digits: keeps a meaningful leading zero. */
export function uniqueAccountNumber(): string {
  return `0${String(randomInt(0, 1_000_000_000)).padStart(9, "0")}`;
}

/** Payload A1 from the test data baseline. */
export function accountPayload(overrides: Partial<CreateAccountRequest> = {}): CreateAccountRequest {
  return {
    accountName: `QA Lương ${randomUUID().slice(0, 6)}`,
    bankName: uniqueBankName(),
    accountNumber: uniqueAccountNumber(),
    initialBalance: 15_000_000,
    ...overrides,
  };
}

/** A string of exactly `length` characters, unique per call (so it can be a bank name). */
export function stringOfLength(length: number, seed = randomUUID().replace(/-/g, "")): string {
  return (seed + "x".repeat(length)).slice(0, length);
}

/** Digits-only string of exactly `length` characters (account number boundary). */
export function digitsOfLength(length: number): string {
  let value = "";
  while (value.length < length) value += String(randomInt(0, 1_000_000_000)).padStart(9, "0");
  return value.slice(0, length);
}

/**
 * Money boundaries (ACC-OPEN-003): 19-digit values exceed Number.MAX_SAFE_INTEGER, so they are
 * kept as strings and spliced into raw JSON with `jsonWithRawNumber`.
 */
export const MONEY = {
  nineteenDigits: "1000000000000000000",
  nineteenDigitsPlusOne: "1000000000000000001",
  nineteenDigitsMax: "9999999999999999999",
  twentyDigits: "10000000000000000000",
} as const;

/** JSON.stringify(body) with `field` written as an unquoted numeric literal (no float rounding). */
export function jsonWithRawNumber(body: Record<string, unknown>, field: string, digits: string): string {
  const marker = `__RAW_NUMBER_${randomUUID()}__`;
  return JSON.stringify({ ...body, [field]: marker }).replace(`"${marker}"`, digits);
}

/** True when `raw` JSON text holds `field` with exactly this numeric literal (no rounding, no quotes). */
export function rawJsonHasNumber(raw: string, field: string, digits: string): boolean {
  return new RegExp(`"${field}"\\s*:\\s*${digits}(?:\\.0+)?(?![0-9])`).test(raw);
}

/** yyyy-MM-dd for "today + offsetDays" in Asia/Ho_Chi_Minh (business date of the backend). */
export function vnDate(offsetDays = 0): string {
  const shifted = new Date(Date.now() + offsetDays * 24 * 60 * 60 * 1000);
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh" }).format(shifted);
}

/** dd/MM/yyyy as shown on the Detail screen. */
export function vnDisplayDate(iso: string | Date): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh" }).format(new Date(iso));
}

/** "15.000.000 đ" – VN display format assumed by the UI suite (ACC-OPEN-011). */
export function vnMoney(amount: number | bigint | string): string {
  const digits = BigInt(amount).toString();
  return `${digits.replace(/\B(?=(\d{3})+(?!\d))/g, ".")} đ`;
}

/** Regex that matches an amount with or without the "đ"/"₫" suffix and with flexible spacing. */
export function moneyPattern(amount: number | bigint | string): RegExp {
  const grouped = BigInt(amount).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  // Lookbehind/lookahead stop "50.000" from matching inside "950.000" or "50.0001".
  return new RegExp(`(?<![\\d.])${grouped.replace(/\./g, "\\.")}(?![\\d.]\\d)\\s*(đ|₫|VND)?`);
}

export const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
