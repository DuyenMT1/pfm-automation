import { test as base } from "@playwright/test";
import { AuthApiClient } from "../api-clients/auth-api.client.js";
import { environment } from "../config/env.js";
type ApiFixtures = {
  authApi: AuthApiClient;
};

export const test = base.extend<ApiFixtures>({
  authApi: async ({ request }, use) => {
    const authApi = new AuthApiClient(
      request,
      environment.apiBaseUrl,
      environment.apiTimeout,
    );
    await use(authApi);
  },
});

export { expect } from "@playwright/test";
