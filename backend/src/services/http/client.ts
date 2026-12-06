import { logger } from "../logging.js";

export type HttpMethod = "GET" | "POST";

export interface HttpRequestOptions {
  method?: HttpMethod;
  headers?: Record<string, string>;
  body?: unknown;
  /** Per-request timeout, in milliseconds. */
  timeoutMs?: number;
  /** Maximum retry count (in addition to the initial attempt). */
  retries?: number;
  /** Caller-provided abort signal (e.g. for client disconnect). */
  signal?: AbortSignal;
}

export interface HttpClientOptions {
  defaultTimeoutMs?: number;
  defaultRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Default headers merged into every request; per-request headers override these. */
  defaultHeaders?: Record<string, string>;
}

/** Error taxonomy from FR-009 / 宪法 III: retryable vs. non-retryable. */
export class HttpError extends Error {
  readonly code: "TIMEOUT" | "NETWORK" | "HTTP_STATUS" | "ABORTED";
  readonly status?: number;
  readonly retryable: boolean;

  constructor(
    message: string,
    opts: { code: HttpError["code"]; retryable: boolean; status?: number },
  ) {
    super(message);
    this.name = "HttpError";
    this.code = opts.code;
    this.retryable = opts.retryable;
    this.status = opts.status;
  }
}

export function isRetryableStatus(status: number): boolean {
  // Timeouts, 5xx and 429 are retryable; 4xx (auth/argument) are not.
  return status === 429 || status >= 500;
}

/** Minimal surface required by adapters; lets tests inject a plain mock. */
export interface HttpClientLike {
  get<T = unknown>(url: string, options?: HttpRequestOptions): Promise<T>;
  post<T = unknown>(url: string, body: unknown, options?: HttpRequestOptions): Promise<T>;
  request<T = unknown>(url: string, options?: HttpRequestOptions): Promise<T>;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/**
 * Thin fetch wrapper enforcing timeout + exponential backoff with jitter,
 * shared by DeepSeek / 高德 / 和风天气 (宪法 III).
 */
export class HttpClient implements HttpClientLike {
  private readonly defaultTimeoutMs: number;
  private readonly defaultRetries: number;
  private readonly baseDelayMs: number;
  private readonly maxDelayMs: number;
  private readonly defaultHeaders: Record<string, string>;

  constructor(options: HttpClientOptions = {}) {
    this.defaultTimeoutMs = options.defaultTimeoutMs ?? 15_000;
    this.defaultRetries = options.defaultRetries ?? 3;
    this.baseDelayMs = options.baseDelayMs ?? 250;
    this.maxDelayMs = options.maxDelayMs ?? 10_000;
    this.defaultHeaders = options.defaultHeaders ?? {};
  }

  async request<T = unknown>(url: string, options: HttpRequestOptions = {}): Promise<T> {
    const retries = options.retries ?? this.defaultRetries;

    for (let attempt = 0; ; attempt++) {
      try {
        return await this.once<T>(url, options);
      } catch (err) {
        const retryable = err instanceof HttpError && err.retryable;
        if (!retryable || attempt >= retries) {
          throw err;
        }
        logger.warn(`HTTP 请求可重试失败（${attempt + 1}/${retries}），退避后重试: ${this.describeError(err)}`);
        await sleep(this.backoffDelay(attempt + 1));
      }
    }
  }

  get<T = unknown>(url: string, options: HttpRequestOptions = {}): Promise<T> {
    return this.request<T>(url, { ...options, method: "GET" });
  }

  post<T = unknown>(url: string, body: unknown, options: HttpRequestOptions = {}): Promise<T> {
    return this.request<T>(url, { ...options, method: "POST", body });
  }

  private async once<T>(url: string, options: HttpRequestOptions): Promise<T> {
    const timeoutMs = options.timeoutMs ?? this.defaultTimeoutMs;
    const controller = new AbortController();
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, timeoutMs);
    const signal = options.signal;
    const onExternalAbort = () => controller.abort();

    if (signal) {
      if (signal.aborted) controller.abort();
      else signal.addEventListener("abort", onExternalAbort, { once: true });
    }

    try {
      const response = await fetch(url, {
        method: options.method ?? "GET",
        headers: { "content-type": "application/json", ...this.defaultHeaders, ...options.headers },
        body: options.body === undefined ? undefined : JSON.stringify(options.body),
        signal: controller.signal,
      });

      const text = await response.text();
      let parsed: unknown = undefined;
      if (text) {
        try {
          parsed = JSON.parse(text);
        } catch {
          parsed = text;
        }
      }

      if (!response.ok) {
        throw new HttpError(`HTTP ${response.status}`, {
          code: "HTTP_STATUS",
          status: response.status,
          retryable: isRetryableStatus(response.status),
        });
      }
      return parsed as T;
    } catch (err) {
      if (err instanceof HttpError) throw err;
      if (controller.signal.aborted) {
        if (timedOut) {
          throw new HttpError(`请求超时（${timeoutMs}ms）`, { code: "TIMEOUT", retryable: true });
        }
        throw new HttpError("请求已中止", { code: "ABORTED", retryable: false });
      }
      const message = err instanceof Error ? err.message : String(err);
      throw new HttpError(`网络错误: ${message}`, { code: "NETWORK", retryable: true });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort", onExternalAbort);
    }
  }

  private backoffDelay(attempt: number): number {
    const exponential = this.baseDelayMs * 2 ** (attempt - 1);
    const capped = Math.min(this.maxDelayMs, exponential);
    // Full jitter in [capped/2, capped].
    return Math.floor(capped / 2 + Math.random() * (capped / 2));
  }

  private describeError(err: unknown): string {
    if (err instanceof HttpError) return `${err.code}${err.status ? ` ${err.status}` : ""}`;
    return err instanceof Error ? err.message : String(err);
  }
}