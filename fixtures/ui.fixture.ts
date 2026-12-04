import { test as base, expect } from "@playwright/test";
import { LoginPage } from "../pages/authentication/login.page.js";
import { RegistrationPage } from "../pages/authentication/registration.page.js";

type UiFixtures = {
  loginPage: LoginPage;
  registrationPage: RegistrationPage;
};

export const test = base.extend<UiFixtures>({
  loginPage: async ({ page }, use) => {
    await use(new LoginPage(page));
  },
  registrationPage: async ({ page }, use) => {
    await use(new RegistrationPage(page));
  },
});

export { expect };
