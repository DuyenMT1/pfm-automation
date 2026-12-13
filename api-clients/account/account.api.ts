import { randomUUID } from "node:crypto";
import type { APIRequestContext, APIResponse } from "@playwright/test";
import { environment } from "../../config/env.js";
import fs from "node:fs";
import path from "node:path";

type Query = Record<string, string | number | boolean>;

/** `undefined` sends no Authorization header (401 cases). */
type Token = string | undefined;

/**
 * Idempotency-Key handling for write endpoints that require it:
 * omitted → a fresh UUID; `null` → no header at all (validation cases).
 */
type IdempotencyKey = string | null | undefined;

/**
 * Account Management API (contract v14) plus the Transaction/Category routes the Account
 * suites need as test data. Same base-URL rule as AuthenticationApi: API_BASE_URL + /api/v1.
 */
export class AccountApi {
  readonly baseUrl = `${environment.apiBaseUrl.replace(/\/+$/, "")}/api/v1`;

  constructor(private readonly request: APIRequestContext) {}

  private headers(
    token: Token,
    extra: Record<string, string> = {},
  ): Record<string, string> {
    return {
      Accept: "application/json",
      // ngrok free tier answers browser-like requests with an HTML interstitial.
      "ngrok-skip-browser-warning": "true",
      ...(token === undefined ? {} : { Authorization: `Bearer ${token}` }),
      ...extra,
    };
  }

  private idempotency(key: IdempotencyKey): Record<string, string> {
    if (key === null) return {};
    return { "Idempotency-Key": key ?? randomUUID() };
  }

  /** `body` is sent as JSON; a string is sent verbatim (malformed JSON, 19-digit numbers). */
  private payload(body: unknown) {
    return typeof body === "string"
      ? { data: body, contentType: { "Content-Type": "application/json" } }
      : { data: body, contentType: {} };
  }

  // ---- Accounts ----

  createAccount(token: Token, body: unknown): Promise<APIResponse> {
    const { data, contentType } = this.payload(body);
    return this.request.post(`${this.baseUrl}/accounts`, {
      data,
      headers: this.headers(token, contentType),
    });
  }

  /** POST /accounts with no body at all. */
  createAccountWithoutBody(token: Token): Promise<APIResponse> {
    return this.request.post(`${this.baseUrl}/accounts`, {
      headers: this.headers(token, { "Content-Type": "application/json" }),
    });
  }

  listAccounts(token: Token, params: Query = {}): Promise<APIResponse> {
    return this.request.get(`${this.baseUrl}/accounts`, {
      params,
      headers: this.headers(token),
    });
  }

  getAccount(token: Token, accountId: string): Promise<APIResponse> {
    return this.request.get(`${this.baseUrl}/accounts/${accountId}`, {
      headers: this.headers(token),
    });
  }

  updateAccount(
    token: Token,
    accountId: string,
    body: unknown,
  ): Promise<APIResponse> {
    const { data, contentType } = this.payload(body);
    return this.request.put(`${this.baseUrl}/accounts/${accountId}`, {
      data,
      headers: this.headers(token, contentType),
    });
  }

  /** ACC-08, decided with BA on 07/12; not yet in API Contract v14 (ACC-OPEN-001). */
  deleteAccount(token: Token, accountId: string): Promise<APIResponse> {
    return this.request.delete(`${this.baseUrl}/accounts/${accountId}`, {
      headers: this.headers(token),
    });
  }

  restoreAccount(token: Token, accountId: string): Promise<APIResponse> {
    return this.request.post(`${this.baseUrl}/accounts/${accountId}/restore`, {
      headers: this.headers(token),
    });
  }

  getBalance(token: Token, accountId: string): Promise<APIResponse> {
    return this.request.get(`${this.baseUrl}/accounts/${accountId}/balance`, {
      headers: this.headers(token),
    });
  }

  // ---- Adjustments ----

  createAdjustment(
    token: Token,
    accountId: string,
    body: unknown,
    key?: IdempotencyKey,
  ): Promise<APIResponse> {
    const { data, contentType } = this.payload(body);
    return this.request.post(
      `${this.baseUrl}/accounts/${accountId}/adjustments`,
      {
        data,
        headers: this.headers(token, {
          ...contentType,
          ...this.idempotency(key),
        }),
      },
    );
  }

  listAdjustments(
    token: Token,
    accountId: string,
    params: Query = {},
  ): Promise<APIResponse> {
    return this.request.get(
      `${this.baseUrl}/accounts/${accountId}/adjustments`,
      { params, headers: this.headers(token) },
    );
  }

  // ---- Transaction / Category (test data and cross-module checks) ----

  /** GET /transactions/{accountId}; repeatable filters are passed as a pre-built query string. */
  listAccountTransactions(
    token: Token,
    accountId: string,
    params: Query = {},
  ): Promise<APIResponse> {
    return this.request.get(`${this.baseUrl}/transactions/${accountId}`, {
      params,
      headers: this.headers(token),
    });
  }

  createTransaction(
    token: Token,
    body: unknown,
    key?: IdempotencyKey,
  ): Promise<APIResponse> {
    const { data, contentType } = this.payload(body);
    return this.request.post(`${this.baseUrl}/transactions`, {
      data,
      headers: this.headers(token, {
        ...contentType,
        ...this.idempotency(key),
      }),
    });
  }

  createCategory(
    token: Token,
    body: {
      name: string;
      group: "EXPENSE" | "INCOME";
      imagePath: string;
    },
  ): Promise<APIResponse> {
    return this.request.post(`${this.baseUrl}/categories`, {
      multipart: {
        name: body.name,
        group: body.group,
        image: {
          name: path.basename(body.imagePath),
          mimeType: "image/png",
          buffer: fs.readFileSync(body.imagePath),
        },
      },
      headers: this.headers(token),
    });
  }
}
