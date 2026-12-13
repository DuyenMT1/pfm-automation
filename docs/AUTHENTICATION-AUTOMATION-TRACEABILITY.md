# Authentication Automation Traceability

Source Confluence suites (all Draft – Pending Review, Version 0.2 – 06/12/2026, based on URD-PFM-001 v14 and API Contract v16):
- UI: 49 cases, page 3244284
- API: 55 cases, page 3244294
- E2E: 15 cases, page 3211507

Total: 119 testcase IDs. v0.2 added UI-037..049, API-042..055 (API-041 moved from automation-only into Confluence) and E2E-012..015 after a gap analysis against the URD and API Contract. Scope is Mobile App MVP. Profile is read-only; no Profile update API automation is in scope.

## Review gates
- AUTH-OPEN-001: Full Name limit conflicts: URD/API specify 255; database `users.full_name` is `VARCHAR(150)`. The 256-character negative test must remain visible as a contract/DB risk until resolved. AUTH-API-TC-041 and AUTH-UI-TC-038 register a 255-character Full Name to detect the DB column being too short.
- AUTH-OPEN-002: Login endpoint `POST /api/v1/auth/sessions` is marked proposed in API Contract v16.
- AUTH-OPEN-003: Logout endpoint `DELETE /api/v1/auth/sessions/current` is marked proposed in API Contract v16.
- AUTH-OPEN-004: Reset-password email delivery depends on KAN-112; mailbox/token automation requires an approved test mailbox integration.
- AUTH-OPEN-005: Profile API contract is unavailable; Profile remains UI-only/read-only.
- AUTH-OPEN-006: Protected-resource path is not specified; revoked-token E2E/API assertions require a confirmed protected endpoint.
- AUTH-OPEN-007: Database assertions, application-log assertions and fault-injection cases require approved test-only infrastructure.
- AUTH-OPEN-008: Validation wording differs between URD v14 and the app: Registration required messages (URD "Vui lòng nhập Password" / "Vui lòng xác nhận Password"; AUTH-UI-TC-002 asserts the app's "Vui lòng nhập mật khẩu" / "Vui lòng nhập lại mật khẩu"), Password length (URD typo "Nhập khẩu phải có từ 8 tới 64 ký tự"; app "Mật khẩu phải có từ 8 đến 64 ký tự."), and Reset Password policy ("Password chưa đáp ứng yêu cầu" vs "same messages as Registration").
- AUTH-OPEN-009: Lockout counter rules are not fully specified: URD says "after 5 wrong logins"; the API Contract says "5 consecutive failures within 15 minutes". Whether a successful Login resets the counter (AUTH-API-TC-049, AUTH-E2E-TC-013) needs BA confirmation.
- AUTH-OPEN-010: Expected results not backed by URD/API: Reset Password invalidates all active sessions (AUTH-E2E-TC-010) and reset tokens are single-use (AUTH-API-TC-040). Confirm before treating failures as defects.

## Test ID allocation
- UI: AUTH-UI-TC-001 through AUTH-UI-TC-049
- API: AUTH-API-TC-001 through AUTH-API-TC-055
- E2E: AUTH-E2E-TC-001 through AUTH-E2E-TC-015

Tests requiring credentials, tokens, mailbox access or endpoint confirmation are gated by environment variables and must not use production accounts or real customer data.

## Environment
See `.env.example`. Use synthetic SIT accounts only. Never commit `.env`, access tokens, reset tokens, or passwords.

## Execution
- `npm run test:auth:api`
- `npm run test:auth:ui`
- `npm run test:auth:e2e`
- `npm run test:auth`

## Playwright source mapping

| Test level | Testcase IDs | Source file |
| --- | --- | --- |
| UI | AUTH-UI-TC-001..049 | `tests/ui/authentication/authentication.confluence.ui.spec.ts` |
| API – Registration | AUTH-API-TC-001..016, 041..046 | `tests/api/authentication/registration.confluence.api.spec.ts` |
| API – Login/Logout | AUTH-API-TC-017..029, 047..052 | `tests/api/authentication/login-logout.confluence.api.spec.ts` |
| API – Forgot/Reset | AUTH-API-TC-030..040, 053..055 | `tests/api/authentication/forgot-reset.confluence.api.spec.ts` |
| E2E | AUTH-E2E-TC-001..015 | `tests/e2e/authentication/authentication.confluence.e2e.spec.ts` |

Forgot/Reset preconditions: AUTH-API-TC-030 and 033 register their own disposable user; TC-038 and 039 send a random token because password-policy and confirmation checks run before the token lookup (verified on SIT, 2026-12-07). Only TC-034, 035 and 040 still need real tokens from the test mailbox (`AUTH_RESET_TOKEN_SUCCESS`, `AUTH_EXPIRED_RESET_TOKEN`, `AUTH_RESET_TOKEN_REUSE`) and skip without them.

Login/Logout and Registration preconditions: AUTH-API-TC-008, 013, 017, 021..026 and 029 register their own disposable users (024/025 lock that user with 5 failed logins; 023 registers a Password with surrounding spaces; 029 uses `/accounts`, overridable by `AUTH_PROTECTED_ENDPOINT`). TC-008 is no longer `fixme`: SIT rejects a 256-character Full Name with 400 VALIDATION_FAILED; the VARCHAR(150) risk stays covered by TC-041.

Shared UI Page Object: `pages/authentication/authentication.page.ts`.

## Important execution behavior

The three new suites are deliberately skipped unless their explicit switch is enabled:
- API: `RUN_AUTH_API=true`
- UI: `RUN_AUTH_UI=true`
- E2E: `RUN_AUTH_E2E=true`

This prevents accidental execution against an unconfigured local/production service. UI and E2E run under the Playwright `mobile-chromium` project (Pixel 7 emulation). API tests use Playwright `APIRequestContext`.

Stateful tests use dedicated synthetic users and separate reset tokens/links.

The UI suite is self-contained: tests that need an account register a fresh synthetic user (`ui.<uuid>@example.com`) through the UI first, so no `AUTH_*_EMAIL/PASSWORD` is required. Reset-link tests use `AUTH_RESET_URL_*` when set, otherwise `/dat-lai-mat-khau?token=<random>` (override the path with `AUTH_RESET_PATH`). Only AUTH-UI-TC-032 (reset success) still needs a real token in `AUTH_RESET_URL_SUCCESS` (AUTH-OPEN-004), so it is skipped without one.

The E2E suite is self-contained in the same way: it registers a fresh `e2e.<uuid>@example.com` user through the API per test and uses `GET /accounts` as the protected resource (override with `AUTH_PROTECTED_ENDPOINT`, relative to `/api/v1`). AUTH-E2E-TC-005 and TC-010 still need a real reset link/token (AUTH-OPEN-004) and are skipped without one.

Data-driven IDs: AUTH-UI-TC-040/041, AUTH-API-TC-042/044/045/054/055 each run as several Playwright tests (one per boundary or rule) under the same testcase ID. AUTH-API-TC-047..052 register their own synthetic users. AUTH-API-TC-050 waits for the 15-minute lock window and runs only with `AUTH_RUN_LOCK_EXPIRY=true`.

API URLs: `API_BASE_URL` is the backend root and `/api/v1` is always appended. On SIT behind ngrok the root is `<host>/api`, so routes resolve to `<host>/api/api/v1/...`, matching what the frontend calls. API requests send `ngrok-skip-browser-warning: true`; without it ngrok answers GETs from the Pixel 7 user agent with an HTML page and status 200. Populate a local `.env` from `.env.example`; never commit secrets or reset tokens.
