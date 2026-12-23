// The app's `/api`: the same routes the hosted relayer served, answered by the demo chain in this browser.
import { demoApi } from "../demo/client";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

interface ErrorBody {
  error?: { code?: string; message?: string };
  code?: string;
  message?: string;
}

export async function api<T>(path: string, init: { method?: string; body?: unknown } = {}): Promise<T> {
  const { status, body } = await demoApi({ method: init.method ?? "GET", path, body: init.body });
  if (status < 400) return body as T;
  const e = (body ?? {}) as ErrorBody;
  const code = e.error?.code ?? e.code ?? `HTTP_${status}`;
  throw new ApiError(status, code, e.error?.message ?? e.message ?? code, body);
}
