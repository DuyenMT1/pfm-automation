import type { APIRequestContext, APIResponse } from "@playwright/test";
import { environment } from "../../config/env.js";

function getAuthApiBaseUrl(): string {
  // API_BASE_URL is the backend root; routes live under /api/v1 (same rule as AuthApiClient).
  // Behind the SIT proxy the root itself is "<host>/api", giving "<host>/api/api/v1".
  return `${environment.apiBaseUrl.replace(/\/+$/, "")}/api/v1`;
}

/**
 * ngrok's free tier answers GETs that carry a browser User-Agent (e.g. the Pixel 7 project)
 * with an HTML warning page and status 200, so the request never reaches the backend.
 */
const DEFAULT_HEADERS = {
  Accept: "application/json",
  "ngrok-skip-browser-warning": "true",
};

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
      headers: DEFAULT_HEADERS,
    });
  }

  login(payload: {
    email: string;
    password: string;
  }): Promise<APIResponse> {
    return this.request.post(`${this.baseUrl}/auth/sessions`, {
      data: payload,
      headers: DEFAULT_HEADERS,
    });
  }

  requestPasswordReset(email: string): Promise<APIResponse> {
    return this.request.post(
      `${this.baseUrl}/auth/password-reset-requests`,
      {
        data: { email },
        headers: DEFAULT_HEADERS,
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
      headers: DEFAULT_HEADERS,
    });
  }

  /**
   * GET a resource that requires authentication. `path` is relative to /api/v1;
   * defaults to AUTH_PROTECTED_ENDPOINT, else /accounts.
   */
  getProtected(
    accessToken: string,
    path = process.env.AUTH_PROTECTED_ENDPOINT || "/accounts",
  ): Promise<APIResponse> {
    return this.request.get(`${this.baseUrl}${path}`, {
      headers: { ...DEFAULT_HEADERS, Authorization: `Bearer ${accessToken}` },
    });
  }

  logout(accessToken: string): Promise<APIResponse> {
    return this.request.delete(
      `${this.baseUrl}/auth/sessions/current`,
      {
        headers: {
          ...DEFAULT_HEADERS,
          Authorization: `Bearer ${accessToken}`,
        },
      },
    );
  }
}
