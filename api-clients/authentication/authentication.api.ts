import type { APIRequestContext, APIResponse } from "@playwright/test";
import { environment } from "../../config/env.js";

function getAuthApiBaseUrl(): string {
  const configuredBaseUrl = environment.apiBaseUrl.replace(/\/+$/, "");

  // The API specification may provide either the host URL or a URL ending in /api.
  return configuredBaseUrl.endsWith("/api")
    ? `${configuredBaseUrl}/v1`
    : `${configuredBaseUrl}/api/v1`;
}

export class AuthenticationApi {
  readonly baseUrl = getAuthApiBaseUrl();

  constructor(private readonly request: APIRequestContext) {}

  register(payload: {
    fullName: string;
    email: string;
    password: string;
    confirmPassword: string;
  }): Promise<APIResponse> {
    return this.request.post(`${this.baseUrl}/auth/registrations`, {
      data: payload,
      headers: { Accept: "application/json" },
    });
  }

  login(payload: {
    email: string;
    password: string;
  }): Promise<APIResponse> {
    return this.request.post(`${this.baseUrl}/auth/sessions`, {
      data: payload,
      headers: { Accept: "application/json" },
    });
  }

  requestPasswordReset(email: string): Promise<APIResponse> {
    return this.request.post(
      `${this.baseUrl}/auth/password-reset-requests`,
      {
        data: { email },
        headers: { Accept: "application/json" },
      },
    );
  }

  resetPassword(payload: {
    token: string;
    newPassword: string;
    confirmPassword: string;
  }): Promise<APIResponse> {
    return this.request.post(`${this.baseUrl}/auth/password-resets`, {
      data: payload,
      headers: { Accept: "application/json" },
    });
  }

  logout(accessToken: string): Promise<APIResponse> {
    return this.request.delete(
      `${this.baseUrl}/auth/sessions/current`,
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );
  }
}
