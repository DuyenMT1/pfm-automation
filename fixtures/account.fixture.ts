import { randomUUID } from "node:crypto";
import {
  test,
  expect,
  type APIRequestContext,
  type APIResponse,
} from "@playwright/test";
import { AccountApi } from "../api-clients/account/account.api.js";
import { AuthenticationApi } from "../api-clients/authentication/authentication.api.js";
import {
  accountPayload,
  PASSWORD,
  vnDate,
} from "../test-data/account/account.data.js";
import type {
  Account,
  AccountDetail,
  AccountList,
  Adjustment,
  CreateAccountRequest,
  ProblemDetails,
} from "../types/account.types.js";

/**
 * Shared helpers for the Account suites (API, UI and E2E).
 * Every test registers its own synthetic user, so tests are independent and parallel-safe.
 */

export type Session = { token: string; email: string; password: string };

export const SKIP_REASON = {
  api: "Set RUN_ACCOUNT_API=true once API_BASE_URL points at an environment with the Account API.",
  ui: "Set RUN_ACCOUNT_UI=true once BASE_URL/API_BASE_URL point at an environment with the Account screens.",
  e2e: "Set RUN_ACCOUNT_E2E=true once the frontend, Account and Transaction APIs are all deployed.",
} as const;

/** Register a disposable synthetic user and log in through the Auth API. */
export async function newSession(
  request: APIRequestContext,
  prefix = "acc",
): Promise<Session> {
  const auth = new AuthenticationApi(request);
  const email = `${prefix}.${randomUUID()}@example.com`;
  const registration = await auth.register({
    fullName: "PFM Account Automation",
    email,
    password: PASSWORD,
    confirmPassword: PASSWORD,
  });
  expect(
    registration.status(),
    `precondition: register synthetic user\n${await registration.text()}`,
  ).toBe(201);
  return {
    ...(await login(request, email, PASSWORD)),
    email,
    password: PASSWORD,
  };
}

export async function login(
  request: APIRequestContext,
  email: string,
  password: string,
): Promise<{ token: string }> {
  const response = await new AuthenticationApi(request).login({
    email,
    password,
  });
  expect(
    response.status(),
    `precondition: login synthetic user\n${await response.text()}`,
  ).toBe(200);
  return { token: (await response.json()).accessToken as string };
}

/** Assert a problem-details error; `code` may list alternatives the contract leaves open. */
export async function expectProblem(
  response: APIResponse,
  status: number,
  code?: string | string[],
): Promise<ProblemDetails> {
  const raw = await response.text();
  expect(response.status(), raw).toBe(status);
  const body = (raw ? JSON.parse(raw) : {}) as ProblemDetails;
  if (code !== undefined) {
    const codes = Array.isArray(code) ? code : [code];
    expect(codes, `errorCode in ${raw}`).toContain(body.errorCode);
  }
  return body;
}

/**
 * Run independent cases (one `test.step` each) and keep going after a failure, so one bad
 * case does not hide the rest. Throws once at the end listing every failed case.
 * Do not use it for steps that depend on the previous one.
 */
export async function eachCase<T>(
  cases: readonly T[],
  name: (item: T) => string,
  run: (item: T) => Promise<unknown>,
): Promise<void> {
  const failures: string[] = [];
  for (const item of cases) {
    try {
      await test.step(name(item), async () => {
        await run(item);
      });
    } catch (error) {
      failures.push(
        `- [${name(item)}] ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  if (failures.length > 0)
    throw new Error(
      `${failures.length}/${cases.length} case(s) failed:\n${failures.join("\n")}`,
    );
}

/** Problem-details fields that must be identical when the API must not disclose existence. */
export function disclosed(body: ProblemDetails) {
  const { status, title, detail, errorCode, type } = body;
  return { status, title, detail, errorCode, type };
}

export async function expectFieldError(
  response: APIResponse,
  field: string,
): Promise<void> {
  const body = await expectProblem(response, 400, "VALIDATION_FAILED");
  expect(
    body.fieldErrors?.map((error) => error.field),
    `fieldErrors of ${JSON.stringify(body)}`,
  ).toContain(field);
}

export async function createAccount(
  api: AccountApi,
  token: string,
  overrides: Partial<CreateAccountRequest> = {},
): Promise<Account> {
  const response = await api.createAccount(token, accountPayload(overrides));
  expect(
    response.status(),
    `precondition: create account\n${await response.text()}`,
  ).toBe(201);
  return (await response.json()) as Account;
}

export async function getDetail(
  api: AccountApi,
  token: string,
  accountId: string,
): Promise<AccountDetail> {
  const response = await api.getAccount(token, accountId);
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()) as AccountDetail;
}

export async function listAll(
  api: AccountApi,
  token: string,
  params: Record<string, string | number> = {},
): Promise<AccountList> {
  const response = await api.listAccounts(token, {
    status: "ALL",
    size: 100,
    ...params,
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()) as AccountList;
}

export async function countAccounts(
  api: AccountApi,
  token: string,
): Promise<number> {
  return (await listAll(api, token)).pagination.totalElements;
}

export async function balanceOf(
  api: AccountApi,
  token: string,
  accountId: string,
): Promise<number> {
  const response = await api.getBalance(token, accountId);
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()).currentBalance as number;
}

export async function adjust(
  api: AccountApi,
  token: string,
  accountId: string,
  targetBalance: number,
  reason?: string,
): Promise<Adjustment> {
  const response = await api.createAdjustment(token, accountId, {
    targetBalance,
    ...(reason === undefined ? {} : { reason }),
  });
  expect(
    response.status(),
    `precondition: adjust balance\n${await response.text()}`,
  ).toBe(201);
  return (await response.json()) as Adjustment;
}

export async function adjustmentsOf(
  api: AccountApi,
  token: string,
  accountId: string,
  params: Record<string, string | number> = {},
) {
  const response = await api.listAdjustments(token, accountId, {
    size: 100,
    ...params,
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()) as {
    items: Adjustment[];
    pagination: AccountList["pagination"];
  };
}

export async function transactionsOf(
  api: AccountApi,
  token: string,
  accountId: string,
  params: Record<string, string | number> = {},
) {
  const response = await api.listAccountTransactions(token, accountId, {
    size: 100,
    ...params,
  });
  expect(response.status(), await response.text()).toBe(200);
  return (await response.json()) as {
    items: Array<Record<string, unknown>>;
    pagination: AccountList["pagination"];
  };
}

/** One EXPENSE and one INCOME category owned by the session user. */
export async function categories(
  api: AccountApi,
  token: string,
): Promise<{ expense: string; income: string }> {
  const ids: Record<string, string> = {};
  for (const group of ["EXPENSE", "INCOME"] as const) {
    const response = await api.createCategory(token, {
      name: `QA ${group} ${randomUUID().slice(0, 6)}`,
      group,
      imagePath: "test-data/images/category.png",
    });
    expect(
      response.status(),
      `precondition: create ${group} category\n${await response.text()}`,
    ).toBe(201);
    ids[group] = (await response.json()).categoryId as string;
  }
  return { expense: ids.EXPENSE!, income: ids.INCOME! };
}

export async function addTransaction(
  api: AccountApi,
  token: string,
  data: {
    accountId: string;
    categoryId: string;
    amount: number;
    transactionDate?: string;
    description?: string;
  },
): Promise<Record<string, unknown>> {
  const response = await api.createTransaction(token, {
    transactionDate: vnDate(),
    description: "QA automation",
    ...data,
  });
  expect(
    response.status(),
    `precondition: create transaction\n${await response.text()}`,
  ).toBe(201);
  return (await response.json()) as Record<string, unknown>;
}

/**
 * The DELETE route is decided (ACC-08, 07/12) but not in API Contract v14. A 404 without
 * ACCOUNT_NOT_FOUND, 405 or 501 means the route is not deployed on this environment.
 */
export async function deleteEndpointMissing(
  response: APIResponse,
): Promise<boolean> {
  if ([405, 501].includes(response.status())) return true;
  if (response.status() !== 404) return false;
  const body = await response.json().catch(() => ({}));
  return body?.errorCode !== "ACCOUNT_NOT_FOUND";
}

const DELETE_MISSING =
  "DELETE /accounts/{id} (ACC-08) is not deployed here (SIT 09/12 answers 405): deploy it, or for read-only DELETED cases set ACC_DELETED_ACCOUNT_ID, ACC_DELETED_OWNER_EMAIL and ACC_DELETED_OWNER_PASSWORD.";

/** Soft-delete an account the session owns (creates D1). Fails (never skips) when the route is not deployed. */
export async function softDelete(
  api: AccountApi,
  token: string,
  accountId: string,
): Promise<void> {
  const response = await api.deleteAccount(token, accountId);
  expect(
    response.status(),
    `precondition: delete account. ${DELETE_MISSING}\n${await response.text()}`,
  ).toBe(204);
}

/**
 * A DELETED account for cases that only read it or expect writes to be rejected.
 * Prefers a fresh account deleted through the API; falls back to the seeded account; fails when neither exists.
 */
export async function readOnlyDeletedAccount(
  api: AccountApi,
  request: APIRequestContext,
): Promise<{ session: Session; accountId: string; seeded: boolean }> {
  const session = await newSession(request);
  const account = await createAccount(api, session.token);
  await adjust(
    api,
    session.token,
    account.accountId,
    14_000_000,
    "QA before delete",
  );
  const response = await api.deleteAccount(session.token, account.accountId);
  if (!(await deleteEndpointMissing(response))) {
    expect(
      response.status(),
      `precondition: delete account\n${await response.text()}`,
    ).toBe(204);
    return { session, accountId: account.accountId, seeded: false };
  }
  const {
    ACC_DELETED_ACCOUNT_ID: id,
    ACC_DELETED_OWNER_EMAIL: email,
    ACC_DELETED_OWNER_PASSWORD: password,
  } = process.env;
  expect(
    Boolean(id && email && password),
    `precondition: DELETED account. ${DELETE_MISSING}`,
  ).toBe(true);
  const owner = await login(request, email!, password!);
  return {
    session: { ...owner, email: email!, password: password! },
    accountId: id!,
    seeded: true,
  };
}

/** Snapshot of everything a failed write must leave untouched. */
export async function accountState(
  api: AccountApi,
  token: string,
  accountId: string,
) {
  const [detail, balance, adjustments] = await Promise.all([
    getDetail(api, token, accountId),
    balanceOf(api, token, accountId),
    adjustmentsOf(api, token, accountId),
  ]);
  return {
    detail,
    balance,
    adjustmentCount: adjustments.pagination.totalElements,
  };
}
