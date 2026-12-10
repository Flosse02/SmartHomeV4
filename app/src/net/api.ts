// Plain-module HTTP client for the SmartHomeV4 dashboard server.
//
// The base URL lives in a module variable (set by ServerProvider) rather than
// being read from context, so non-React code — sync queues, the headless
// widget task — can call `req()` too. Same indirection SmartPan's apiConfig.ts used.

let baseUrl: string | null = null;

export function setBaseUrl(url: string | null) {
  baseUrl = url;
}

export function getBaseUrl(): string | null {
  return baseUrl;
}

/** Turn a server-relative path (e.g. "/uploads/x.jpg") into an absolute URL. */
export function absoluteUrl(pathOrUrl: string | undefined | null): string | undefined {
  if (!pathOrUrl) return undefined;
  if (/^(https?:|data:|file:)/.test(pathOrUrl)) return pathOrUrl;
  return baseUrl ? `${baseUrl}${pathOrUrl.startsWith('/') ? '' : '/'}${pathOrUrl}` : undefined;
}

export class ApiError extends Error {
  constructor(message: string, readonly status?: number) {
    super(message);
    this.name = 'ApiError';
  }
}

const DEFAULT_TIMEOUT_MS = 8000;

export async function req<T = unknown>(
  path: string,
  init: RequestInit & { json?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  if (!baseUrl) throw new ApiError('No server configured');

  const { json, timeoutMs = DEFAULT_TIMEOUT_MS, headers, ...rest } = init;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const res = await fetch(`${baseUrl}${path}`, {
      ...rest,
      headers: {
        Accept: 'application/json',
        ...(json !== undefined ? { 'Content-Type': 'application/json' } : {}),
        ...headers,
      },
      body: json !== undefined ? JSON.stringify(json) : rest.body,
      signal: controller.signal,
    });
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      throw new ApiError(text || `HTTP ${res.status}`, res.status);
    }
    if (res.status === 204) return undefined as T;
    const type = res.headers.get('content-type') ?? '';
    return (type.includes('application/json') ? await res.json() : await res.text()) as T;
  } catch (e) {
    if (e instanceof ApiError) throw e;
    if ((e as Error)?.name === 'AbortError') throw new ApiError('Server did not respond');
    throw new ApiError('Cannot reach server');
  } finally {
    clearTimeout(timer);
  }
}
