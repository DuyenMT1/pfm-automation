# Authentication Automation Traceability

Source Confluence suites (all Draft – Pending Review):
- UI: 36 cases, page 3244284
- API: 40 cases, page 3244294
- E2E: 11 cases, page 3211507

Total: 87 testcase IDs. Scope is Mobile App MVP. Profile is read-only; no Profile update API automation is in scope.

## Review gates
- AUTH-OPEN-001: Full Name limit conflicts: URD/API specify 255; database `users.full_name` is `VARCHAR(150)`. The 256-character negative test must remain visible as a contract/DB risk until resolved.
- AUTH-OPEN-002: Login endpoint `POST /api/v1/auth/sessions` is marked proposed in API Contract v16.
- AUTH-OPEN-003: Logout endpoint `DELETE /api/v1/auth/sessions/current` is marked proposed in API Contract v16.
- AUTH-OPEN-004: Reset-password email delivery depends on KAN-112; mailbox/token automation requires an approved test mailbox integration.
- AUTH-OPEN-005: Profile API contract is unavailable; Profile remains UI-only/read-only.
- AUTH-OPEN-006: Protected-resource path is not specified; revoked-token E2E/API assertions require a confirmed protected endpoint.
- AUTH-OPEN-007: Database assertions, application-log assertions and fault-injection cases require approved test-only infrastructure.

## Test ID allocation
- UI: AUTH-UI-TC-001 through AUTH-UI-TC-036
- API: AUTH-API-TC-001 through AUTH-API-TC-040
- E2E: AUTH-E2E-TC-001 through AUTH-E2E-TC-011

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
| UI | AUTH-UI-TC-001..036 | `tests/ui/authentication/authentication.confluence.ui.spec.ts` |
| API – Registration | AUTH-API-TC-001..016 | `tests/api/authentication/registration.confluence.api.spec.ts` |
| API – Login/Logout | AUTH-API-TC-017..029 | `tests/api/authentication/login-logout.confluence.api.spec.ts` |
| API – Forgot/Reset | AUTH-API-TC-030..040 | `tests/api/authentication/forgot-reset.confluence.api.spec.ts` |
| E2E | AUTH-E2E-TC-001..011 | `tests/e2e/authentication/authentication.confluence.e2e.spec.ts` |

Shared UI Page Object: `pages/authentication/authentication.page.ts`.

## Important execution behavior

The three new suites are deliberately skipped unless their explicit switch is enabled:
- API: `RUN_AUTH_API=true`
- UI: `RUN_AUTH_UI=true`
- E2E: `RUN_AUTH_E2E=true`

This prevents accidental execution against an unconfigured local/production service. UI and E2E run under the Playwright `mobile-chromium` project (Pixel 7 emulation). API tests use Playwright `APIRequestContext`.

Stateful tests use dedicated synthetic users and separate reset tokens/links. Populate a local `.env` from `.env.example`; never commit secrets or reset tokens.
