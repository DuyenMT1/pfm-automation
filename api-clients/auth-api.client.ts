import type { APIRequestContext, APIResponse } from "@playwright/test";
import { BaseApiClient } from "./base-api.client.js";
import type {
  ForgotPasswordRequest,
  LoginRequest,
  RegistrationRequest,
  ResetPasswordRequest,
} from "../types/auth.types.js";

export class AuthApiClient extends BaseApiClient {
  constructor(request: APIRequestContext, baseUrl: string, timeout: number) {
    super(request, baseUrl, timeout);
  }

  async registration(data: RegistrationRequest | Record<string, unknown>): Promise<APIResponse> {
    return this.post("/api/v1/auth/registrations", data);
  }

  async login(data: LoginRequest): Promise<APIResponse> {
    return this.post("/api/v1/auth/sessions", data);
  }

  async forgotPassword(data: ForgotPasswordRequest | Record<string, unknown>): Promise<APIResponse> {
    return this.post("/api/v1/auth/password-reset-requests", data);
  }

  async resetPassword(data: ResetPasswordRequest | Record<string, unknown>): Promise<APIResponse> {
    return this.post("/api/v1/auth/password-resets", data);
  }
}
