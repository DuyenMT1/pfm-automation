import type { APIRequestContext, APIResponse } from "@playwright/test";
import { BaseApiClient } from "./base-api.client.js";
import type { RegistrationRequest, LoginRequest } from "../types/auth.types.js";

export class AuthApiClient extends BaseApiClient {
  constructor(request: APIRequestContext, baseUrl: string, timeout: number) {
    super(request, baseUrl, timeout);
  }

  // Registration api
  async registration(data: unknown): Promise<APIResponse> {
    return this.post("/api/v1/auth/registrations", data);
  }

  // Login api
  async login(data: LoginRequest): Promise<APIResponse> {
    return this.post("/api/v1/auth/sessions", data);
  }
}
