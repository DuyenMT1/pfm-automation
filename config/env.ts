import "dotenv/config";

//Get enviroment variable with default value
function getEnv(name: string, defaultValue: string): string {
  return process.env[name] || defaultValue;
}

//Get and validate numeric enviroment variable
function getNumberEnv(name: string, defaulValue: number): number {
  const value = process.env[name];

  if (!value) {
    return defaulValue;
  }
  const numberValue = Number(value);

  if (!Number.isFinite(numberValue) || numberValue <= 0) {
    throw new Error(
      `Invalid environment variable: ${name}. Expected a positive number.`,
    );
  }

  return numberValue;
}

// Centralized enviroment configuration
export const environment = {
  testEnv: getEnv("TEST_ENV", "local"),
  baseUrl: getEnv("BASE_URL", "http://localhost:4200"),
  apiBaseUrl: getEnv("API_BASE_URL", "http://localhost:3000"),
  apiTimeout: getNumberEnv("API_TIMEOUT", 15000),
} as const;
