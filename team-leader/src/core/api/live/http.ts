import { NotFoundError } from '../shared';

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly details?: Record<string, unknown>;

  constructor(status: number, message: string, code?: string, details?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export type QueryValue = string | number | boolean | undefined | null;
export type QueryParams = Record<string, QueryValue | QueryValue[]>;

export interface RequestOptions {
  body?: unknown;
  query?: QueryParams;
  skipAuth?: boolean;
  retryOn401?: boolean;
  signal?: AbortSignal;
}

export interface HttpClientConfig {
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  getAccessToken: () => string | null;
  onUnauthorized: () => Promise<boolean>;
  onSessionExpired: () => void;
}

function buildUrl(baseUrl: string, path: string, query?: QueryParams): string {
  const cleanBase = baseUrl.replace(/\/$/, '');
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  if (!query) return `${cleanBase}${cleanPath}`;
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value === undefined || value === null || value === '') continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined && item !== null && item !== '') params.append(key, String(item));
      }
    } else {
      params.append(key, String(value));
    }
  }
  const qs = params.toString();
  return qs ? `${cleanBase}${cleanPath}?${qs}` : `${cleanBase}${cleanPath}`;
}

async function parseBody(response: Response): Promise<unknown> {
  if (response.status === 204) return undefined;
  const text = await response.text();
  if (!text) return undefined;
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function extractError(status: number, payload: unknown, fallback: string): { message: string; code?: string; details?: Record<string, unknown> } {
  if (payload && typeof payload === 'object') {
    const obj = payload as Record<string, unknown>;
    const rawMsg = obj.message;
    const message = Array.isArray(rawMsg) ? rawMsg.map(String).join(', ') : typeof rawMsg === 'string' ? rawMsg : fallback;
    const code = typeof obj.code === 'string' ? obj.code : undefined;
    return { message, code, details: obj };
  }
  if (typeof payload === 'string' && payload.trim()) {
    return { message: payload };
  }
  return { message: fallback || `HTTP ${status}` };
}

export function createHttpClient(config: HttpClientConfig) {
  const baseUrl = config.baseUrl ?? '/api/v1';
  const fetchFn = config.fetchImpl ?? ((input: RequestInfo | URL, init?: RequestInit) => globalThis.fetch(input, init));

  /** The answer as it is, for a file or a stream. Signs in again when needed, and throws for an error status. */
  async function open(method: string, path: string, options: RequestOptions = {}): Promise<Response> {
    const url = buildUrl(baseUrl, path, options.query);
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (!options.skipAuth) {
      const token = config.getAccessToken();
      if (token) headers['Authorization'] = `Bearer ${token}`;
    }

    const response = await fetchFn(url, {
      method,
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });

    if (response.status === 401 && !options.skipAuth) {
      if (options.retryOn401 !== false) {
        const refreshed = await config.onUnauthorized();
        if (refreshed) {
          return open(method, path, { ...options, retryOn401: false });
        }
      }
      config.onSessionExpired();
      const payload = await parseBody(response);
      const err = extractError(401, payload, 'Unauthorized');
      throw new ApiError(401, err.message, err.code, err.details);
    }

    if (response.ok) return response;
    const payload = await parseBody(response);

    if (response.status === 404) {
      const err = extractError(404, payload, 'Resource not found');
      throw new NotFoundError(err.message);
    }

    const err = extractError(response.status, payload, response.statusText || `HTTP ${response.status}`);
    throw new ApiError(response.status, err.message, err.code, err.details);
  }

  async function request<T>(method: string, path: string, options: RequestOptions = {}): Promise<T> {
    return (await parseBody(await open(method, path, options))) as T;
  }

  return {
    open,
    request,
    get: <T>(path: string, query?: QueryParams, options?: Omit<RequestOptions, 'query' | 'body'>) => request<T>('GET', path, { ...options, query }),
    post: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'body'>) => request<T>('POST', path, { ...options, body }),
    put: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'body'>) => request<T>('PUT', path, { ...options, body }),
    patch: <T>(path: string, body?: unknown, options?: Omit<RequestOptions, 'body'>) => request<T>('PATCH', path, { ...options, body }),
    del: <T>(path: string, options?: Omit<RequestOptions, 'body'>) => request<T>('DELETE', path, options),
  };
}

export type HttpClient = ReturnType<typeof createHttpClient>;
