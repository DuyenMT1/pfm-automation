# Account Automation Traceability

Source Confluence suites (folder 02. SIT › Account Management; all Draft – Pending Review, Version 0.2 – 07/12/2026, based on URD-PFM-002 v22, Account API Contract v14, Transaction API Contract v9 and the BA answers on the URD of 06/12 and 07/12):
- API (1/2), create / list / detail / update / delete: 71 cases, page 3211717
- API (2/2), balance / history / adjustment / restore: 46 cases, page 3244528
- UI: 64 cases, page 3277258
- E2E: 14 cases, page 3310040

Total: 195 testcase IDs. Scope is Mobile App MVP (Jira epic KAN-6).

## Test ID allocation
- API: ACC-API-TC-001 through ACC-API-TC-117 (108–117 are ACC-08 Delete, added in v0.2)
- UI: ACC-UI-TC-001 through ACC-UI-TC-064 (059–064 added in v0.2; 026 rewritten)
- E2E: ACC-E2E-TC-001 through ACC-E2E-TC-014 (014 added in v0.2)

## Playwright source mapping

| Test level | Testcase IDs | Source file | Project |
| --- | --- | --- | --- |
| API | ACC-API-TC-001..029 | `tests/api/account/account-create.confluence.api.spec.ts` | chromium |
| API | ACC-API-TC-030..045 | `tests/api/account/account-query.confluence.api.spec.ts` | chromium |
| API | ACC-API-TC-046..061 | `tests/api/account/account-update.confluence.api.spec.ts` | chromium |
| API | ACC-API-TC-108..117 | `tests/api/account/account-delete.confluence.api.spec.ts` | chromium |
| API | ACC-API-TC-062..074 | `tests/api/account/account-balance-history.confluence.api.spec.ts` | chromium |
| API | ACC-API-TC-075..098 | `tests/api/account/account-adjustment.confluence.api.spec.ts` | chromium |
| API | ACC-API-TC-099..107 | `tests/api/account/account-restore.confluence.api.spec.ts` | chromium |
| UI | ACC-UI-TC-001..064 | `tests/ui/account/account.confluence.ui.spec.ts` | mobile-chromium |
| E2E | ACC-E2E-TC-001..014 | `tests/e2e/account/account.confluence.e2e.spec.ts` | mobile-chromium |

Supporting code: `api-clients/account/account.api.ts` (Account + the Transaction/Category routes used as test data), `fixtures/account.fixture.ts` (synthetic user, assertions, DELETED-account helpers), `pages/account/account.page.ts` (routes and bilingual locators), `test-data/account/account.data.ts`, `types/account.types.ts`.

## Environment gates
- `RUN_ACCOUNT_API`, `RUN_ACCOUNT_UI`, `RUN_ACCOUNT_E2E`: suite switches, default skipped (same pattern as the auth suites).
- Inside the suites **no case is skipped**: a case whose precondition is missing runs and fails with a message that names the cause, so the gap stays visible.
- `DELETE /api/v1/accounts/{id}` (ACC-08) is decided but not in API Contract v14, and SIT answers 405 (checked 09/12/2026; `POST /delete`, `/archive`, `PATCH`, `PUT /status` all 404/405). Every case that needs a DELETED account (API-030..033, 041, 055, 056, 086, 099..107, 108..117 and the UI/E2E delete cases) therefore fails at the precondition until the route is deployed. Read-only DELETED cases (041, 056, 086, 110) can instead use a seeded account: `ACC_DELETED_ACCOUNT_ID` with its owner `ACC_DELETED_OWNER_EMAIL` / `ACC_DELETED_OWNER_PASSWORD` (optional).
- The delete confirmation popup cases (UI-026, 059–063; E2E-002, 014) run unconditionally and fail while the frontend has no popup behind "Xóa tài khoản".
- ACC-UI-TC-024 pins `createdAt` to 2026-12-08T18:30:00Z through a route override, so it no longer depends on the time of day.
- `ACC_BALANCE_AFTER_FIELD`: JSON name of "Số dư sau giao dịch" once KAN-222 delivers it (default `balanceAfter`).
- Every test registers its own synthetic user (`acc.<uuid>@example.com`, `ui.acc.*`, `e2e.acc.*`) and its own categories through the Category API; no shared or production accounts.

## Review gates (ACC-OPEN items kept visible in the suites)
- ACC-OPEN-001: ACC-08 Delete not yet in URD / API Contract / Jira; toast wording not decided (UI-060 asserts a toast exists, not its text). SIT 09/12/2026: `DELETE /accounts/{id}` answers 405 and the delete popup is missing. Follow-up questions (deploy date, seeded DELETED accounts, toast text) posted as a reply in the ACC-08 thread on the URD (comment 4456479).
- ACC-OPEN-002: Contract not updated for BA answers of 06/12 (account number required on create, initial balance integer ≤ 19 digits, edit of DELETED → 409 ACCOUNT_NOT_ACTIVE).
- ACC-OPEN-003: 19-digit amounts exceed int64 / JS Number. API cases compare raw JSON text; requests are sent as raw JSON so the client never rounds.
- ACC-OPEN-004: Account number optional on edit (API-051, UI-031).
- ACC-OPEN-005 / KAN-222: balance after transaction missing (API-073, UI-041, E2E-004). Expected to fail until delivered; annotated with the Jira key.
- ACC-OPEN-006/007: idempotent replay and concurrency (API-084, 090; E2E-009).
- ACC-OPEN-008: `summary.totalBalance` assumed to count ACTIVE only (API-033, E2E-011).
- ACC-OPEN-009: duplicates and restore (API-055, 104; E2E-012). Question to BA posted 09/12/2026 on the URD (inline comment 4554780, ACC-01 uniqueness rule): do DELETED accounts count for the Bank + Number duplicate check on create/edit, and what happens on edit after a restore that left two ACTIVE twins. QA proposal: only ACTIVE accounts count.
- ACC-OPEN-014: delete when linked to Debt/Budget — no case yet.

## Frontend vs. URD differences found while automating (SIT build, 07/12/2026)
Read from the deployed bundle and `assets/i18n/vi.json`. The tests assert the URD/BA decision, so these surface as failures to triage:
- List group titles are "Tài khoản ACTIVE" / "Tài khoản DELETED"; URD/BA: "Tài khoản đang hoạt động" / "Tài khoản đã xóa" (UI-016). Locators accept both so other cases still run.
- Edit → Hủy navigates to the list; BA 06/12: back to Detail (UI-034).
- List cards mask the account number ("•••• 6789"); UI-013/017/018 expect the number shown.
- Groups are hidden when empty, so the "0" counts of UI-020 are not rendered.
- Adjustment flow is two-step ("Kiểm tra điều chỉnh" → dialog "Xác nhận điều chỉnh"), field label "Số dư thực tế", message "Số dư thực tế phải khác số dư hiện tại." (URD: one "Xác nhận", "Số dư muốn điều chỉnh", "Số dư phải khác số dư hiện tại"). The page object handles both flows; UI-044 accepts both wordings.
- Restore handles `409 ACCOUNT_ALREADY_EXISTS` with a dedicated message, while BA said restore does not check duplicates (ACC-OPEN-009).
- Create stays on the form after success (form reset + toast "Tạo tài khoản ngân hàng thành công.").
- The UI amount input uses `Number()`, so a 19-digit value above 2^53 loses precision (E2E-013, ACC-OPEN-003).

## Execution
- `npm run test:account:api`
- `npm run test:account:ui`
- `npm run test:account:e2e`
- `npm run test:account`
