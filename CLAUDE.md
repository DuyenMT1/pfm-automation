# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

Playwright + TypeScript test-automation framework for the PFM (Mobile App MVP) project. There is no application code here — only API, UI and E2E tests that run against an externally deployed frontend (`BASE_URL`) and backend (`API_BASE_URL`).

## Commands

```bash
npm ci && npx playwright install chromium   # setup
npx tsc --noEmit                            # typecheck (CI runs this; there is no lint step)
npm test                                    # all tests
npm run test:auth                           # all authentication suites (api + ui + e2e)
npm run test:auth:api                       # Confluence API suites only
npm run test:auth:ui                        # UI suite, mobile-chromium project
npm run test:auth:e2e                       # E2E suite, mobile-chromium project
npm run test:report                         # open last HTML report
```

Single file / single test:

```bash
npx playwright test tests/api/authentication/login-logout.confluence.api.spec.ts
npx playwright test -g "AUTH-API-TC-017"
```

## Git workflow

- Remotes: `gitlab` (https://gitlab.com/pfm6381848/pfm-automation-test, primary) and `origin` (GitHub, legacy).
- **Never commit or code directly on `main`.** `main` only receives merges from `develop`.
- Start every change from an up-to-date `develop` on a branch named `feature/<JIRA-KEY>` (e.g. `feature/KAN-21`); add a short slug only if one ticket needs several branches (`feature/KAN-21-registration-ui`).
- Commit messages start with the ticket key: `KAN-21: assert registration validation messages`.
- Push the feature branch to `gitlab` and open a Merge Request **into `develop`**; do not merge it yourself. Before pushing run `npx tsc --noEmit`.
- If you find yourself on `main` or `develop` with uncommitted work, create the `feature/<JIRA-KEY>` branch first (`git switch -c feature/<KEY>`) and commit there. Ask for the ticket key if it is not known.

## Environment and suite gating

- Config is loaded via `dotenv` in `config/env.ts` (`environment.baseUrl`, `apiBaseUrl`, `apiTimeout`). Copy `.env.example` to `.env`; `.env` is gitignored.
- The Confluence-derived suites are **skipped by default**. They only run when their switch is set: `RUN_AUTH_API=true`, `RUN_AUTH_UI=true`, `RUN_AUTH_E2E=true`. This is deliberate, to avoid hitting an unconfigured or production service — CI runs them only for test discovery/typecheck, so they report as skipped there.
- Inside suites, individual tests further `test.skip(...)` when required env is missing: synthetic SIT credentials (`AUTH_*_EMAIL/PASSWORD`), reset tokens/URLs, `AUTH_PROTECTED_ENDPOINT`, or endpoint-confirmation flags (`AUTH_LOGIN_ENDPOINT_CONFIRMED`, `AUTH_LOGOUT_ENDPOINT_CONFIRMED`) for API routes still marked "proposed" in API Contract v16. Keep this pattern when adding tests: gate on env, give the skip a reason that says which variable to set.
- Only synthetic test accounts; never real/production users.

## Architecture

- **Playwright projects** (`playwright.config.ts`): anything under `tests/ui/` or `tests/e2e/` runs only in `mobile-chromium` (Pixel 7 emulation); everything else (API, `tests/example.spec.ts`) runs in `chromium`. Placement of a spec file therefore decides its project.
- **Two API client styles coexist:**
  - `api-clients/authentication/authentication.api.ts` (`AuthenticationApi`) — used by the `*.confluence.api.spec.ts` suites. Instantiated directly with `request`; it normalizes `API_BASE_URL` to end in `/api/v1` whether or not the env value already ends in `/api`.
  - `api-clients/auth-api.client.ts` (`AuthApiClient` extends `BaseApiClient`) — older style, exposed via the `authApi` fixture in `fixtures/api.fixture.ts`, used by `login.spec.ts`, `registration.spec.ts`, `registration.api.spec.ts`. Paths are hard-coded with `/api/v1`.
- **UI Page Object:** `pages/authentication/authentication.page.ts` locates elements by accessible label/role using regexes that match both Vietnamese and English text (e.g. `/đăng nhập/i`, `/họ và tên|full name/i`). Preserve the bilingual matching when editing locators.
- **Test data:** `test-data/auth/*.data.ts` (factories using `randomUUID()` for unique emails); request/response types in `types/auth.types.ts`.
- **ESM + NodeNext:** `"type": "module"` with `module: nodenext` and `verbatimModuleSyntax` — relative imports must use the `.js` extension (even for `.ts` files) and type-only imports must use `import type`.

## Test-case traceability

Specs named `*.confluence.*.spec.ts` implement Confluence test cases and embed the ID in each test title (`AUTH-UI-TC-001..036`, `AUTH-API-TC-001..040`, `AUTH-E2E-TC-001..011`). `docs/AUTHENTICATION-AUTOMATION-TRACEABILITY.md` maps ID ranges to files and lists open review gates (`AUTH-OPEN-001..007`, e.g. unconfirmed login/logout endpoints, Full Name 255 vs `VARCHAR(150)`, reset-email dependency on KAN-112). Update that doc when adding, moving or renumbering cases, and keep known-risk tests visible rather than deleting them.
