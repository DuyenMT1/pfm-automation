import type { APIRequestContext, APIResponse } from "@playwright/test";

export class BaseApiClient {
  constructor(
    protected request: APIRequestContext,
    protected baseUrl: string,
    protected timeout: number,
  ) {}

  protected async post(endpoint: string, data: unknown): Promise<APIResponse> {
    return this.request.post(`${this.baseUrl}${endpoint}`, {
      data,
      timeout: this.timeout,
      headers: {
        "Content-Type": "application/json",
      },
    });
  }

  protected async get(endpoint: string): Promise<APIResponse> {
    return this.request.get(`${this.baseUrl}${endpoint}`, {
      timeout: this.timeout,
    });
  }
}
