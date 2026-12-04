export const loginTestData = {
  validUser: {
    email: process.env.UI_LOGIN_EMAIL ?? "",
    password: process.env.UI_LOGIN_PASSWORD ?? "",
  },
  invalidFormatEmail: "invalid-email",
  validFormatEmail: process.env.UI_TEST_EMAIL ?? "",
  nonEmptyPassword: process.env.UI_TEST_PASSWORD ?? "",
  unknownUser: {
    email: process.env.UI_LOGIN_UNKNOWN_EMAIL ?? "",
    password: process.env.UI_LOGIN_UNKNOWN_PASSWORD ?? "",
  },
} as const;
