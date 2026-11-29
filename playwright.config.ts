import { defineConfig, devices } from "@playwright/test";
import { environment } from "./config/env.js";

export default defineConfig({
  // Thư mục chứa test cases
  testDir: "./tests",

  // Không chạy test trong cùng file song song nếu chưa cần
  fullyParallel: true,

  // Ngăn test.only bị commit lên repository
  forbidOnly: !!process.env.CI,

  // Chạy lại test nếu thất bại trên CI
  retries: process.env.CI ? 2 : 0,

  // Số worker chạy đồng thời
  workers: process.env.CI ? 2 : 4,

  // Reporter
  reporter: [["list"], ["html", { open: "never" }]],

  // Cấu hình chung cho tất cả tests
  use: {
    // Base URL của ứng dụng PFM
    // Sẽ cấu hình URL thật sau khi xác nhận môi trường
    baseURL: environment.baseUrl,

    // Thu thập screenshot khi test thất bại
    screenshot: "only-on-failure",

    // Ghi video khi test thất bại
    video: "retain-on-failure",

    // Thu thập trace khi test chạy lại
    trace: "on-first-retry",

    // Timeout cho mỗi action
    actionTimeout: 10_000,

    // Timeout cho navigation
    navigationTimeout: 15_000,
  },

  // Timeout cho mỗi test
  timeout: 30_000,

  // Timeout cho expect
  expect: {
    timeout: 5_000,
  },

  // Cấu hình browser projects
  projects: [
    {
      name: "chromium",
      use: { ...devices["Desktop Chrome"] },
    },
  ],

  // Thư mục lưu kết quả
  outputDir: "./test-results/",
});
