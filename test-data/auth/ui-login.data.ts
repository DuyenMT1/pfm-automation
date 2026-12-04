export const loginTestData = {
  validUser: {
    email: process.env.UI_LOGIN_EMAIL ?? "",
    password: process.env.UI_LOGIN_PASSWORD ?? "",
  },
  invalidFormatEmail: "invalid-email",
  unknownUser: {
    email: process.env.UI_LOGIN_UNKNOWN_EMAIL ?? "",
    password: process.env.UI_LOGIN_UNKNOWN_PASSWORD ?? "",
  },
} as const;
