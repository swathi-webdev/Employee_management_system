import type { ApiErrorResponse, ApiSuccessResponse } from '@/types/api';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_BASE_URL ?? 'http://localhost:4000/api/v1';

const GET_CACHE_TTL_MS = 120000;
const MAX_CACHE_ENTRIES = 120;

interface CachedEntry {
  expiresAt: number;
  payload: ApiSuccessResponse<unknown>;
}

const getResponseCache = new Map<string, CachedEntry>();
const inFlightGetRequests = new Map<string, Promise<ApiSuccessResponse<unknown>>>();

export function invalidateApiCache(pathPrefix?: string): void {
  if (!pathPrefix) {
    getResponseCache.clear();
    return;
  }
  for (const key of getResponseCache.keys()) {
    if (key.includes(pathPrefix)) {
      getResponseCache.delete(key);
    }
  }
}

export function peekApiCache<T>(path: string): ApiSuccessResponse<T> | null {
  if (typeof window === 'undefined') return null;
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const portal = getActivePortal();
  const cacheKey = `${portal ?? 'NONE'}:${API_BASE_URL}${normalizedPath}`;
  const cached = getResponseCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.payload as ApiSuccessResponse<T>;
  }
  if (cached) {
    getResponseCache.delete(cacheKey);
  }
  return null;
}

function setCachedGet(key: string, payload: ApiSuccessResponse<unknown>): void {
  if (getResponseCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = getResponseCache.keys().next().value;
    if (oldestKey !== undefined) {
      getResponseCache.delete(oldestKey);
    }
  }
  getResponseCache.set(key, {
    expiresAt: Date.now() + GET_CACHE_TTL_MS,
    payload
  });
}

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly details?: unknown;

  constructor(status: number, code: string, message: string, details?: unknown) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    Object.setPrototypeOf(this, ApiClientError.prototype);
  }
}

function getCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie
    .split('; ')
    .find((row) => row.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.split('=')[1] ?? '') : undefined;
}

function getActivePortal(): 'ADMIN' | 'EMPLOYEE' | null {
  if (typeof window === 'undefined') return null;
  const pathname = window.location.pathname;
  if (pathname.startsWith('/admin')) return 'ADMIN';
  if (pathname.startsWith('/employee')) return 'EMPLOYEE';
  return null;
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<ApiSuccessResponse<T>> {
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const url = `${API_BASE_URL}${normalizedPath}`;
  const method = (options.method ?? 'GET').toUpperCase();
  const headers = new Headers(options.headers);
  const portal = getActivePortal();

  if (portal && !headers.has('X-EMS-Portal')) {
    headers.set('X-EMS-Portal', portal);
  }

  if (!(options.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method)) {
    invalidateApiCache();
    const csrfCookieName =
      portal === 'ADMIN'
        ? 'ems_admin_csrf'
        : portal === 'EMPLOYEE'
          ? 'ems_employee_csrf'
          : 'ems_csrf';
    const csrfToken = getCookie(csrfCookieName) ?? getCookie('ems_csrf');
    if (csrfToken) {
      headers.set('X-CSRF-Token', csrfToken);
    }
  }

  const canDedupeGet = method === 'GET' && !options.signal;
  const canCacheGet =
    canDedupeGet &&
    options.cache !== 'no-store' &&
    !normalizedPath.startsWith('/auth/me') &&
    !normalizedPath.startsWith('/attendance/today');
  const cacheKey = `${portal ?? 'NONE'}:${url}`;

  if (canCacheGet) {
    const cached = getResponseCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.payload as ApiSuccessResponse<T>;
    }
    if (cached) {
      getResponseCache.delete(cacheKey);
    }
  }

  if (canDedupeGet) {
    const existing = inFlightGetRequests.get(cacheKey);
    if (existing) {
      return existing as Promise<ApiSuccessResponse<T>>;
    }
  }

  const execute = async (): Promise<ApiSuccessResponse<T>> => {
    const response = await fetch(url, {
      ...options,
      method,
      headers,
      credentials: 'include'
    });

    const payload = (await response.json()) as ApiSuccessResponse<T> | ApiErrorResponse;

    if (!response.ok || !payload.success) {
      const errorPayload = !payload.success ? payload.error : undefined;
      let message = errorPayload?.message ?? `Request failed with status ${response.status}`;
      if (
        message === 'Validation failed' &&
        errorPayload?.details &&
        typeof errorPayload.details === 'object'
      ) {
        const firstFieldError = Object.values(
          errorPayload.details as Record<string, string[] | undefined>
        )
          .flat()
          .find((m): m is string => typeof m === 'string' && m.length > 0);
        if (firstFieldError) {
          message = firstFieldError;
        }
      }
      throw new ApiClientError(
        response.status,
        errorPayload?.code ?? 'REQUEST_FAILED',
        message,
        errorPayload?.details
      );
    }

    if (canCacheGet) {
      setCachedGet(cacheKey, payload);
    }

    return payload;
  };

  if (!canDedupeGet) {
    return execute();
  }

  const requestPromise = execute().finally(() => {
    inFlightGetRequests.delete(cacheKey);
  });
  inFlightGetRequests.set(cacheKey, requestPromise);
  return requestPromise;
}

export const apiClient = {
  get: <T>(path: string, options?: RequestInit) =>
    apiRequest<T>(path, { ...options, method: 'GET' }),
  post: <T>(path: string, body?: unknown, options?: RequestInit) =>
    apiRequest<T>(path, {
      ...options,
      method: 'POST',
      body: body instanceof FormData ? body : JSON.stringify(body ?? {})
    }),
  patch: <T>(path: string, body?: unknown, options?: RequestInit) =>
    apiRequest<T>(path, {
      ...options,
      method: 'PATCH',
      body: body instanceof FormData ? body : JSON.stringify(body ?? {})
    }),
  delete: <T>(path: string, options?: RequestInit) =>
    apiRequest<T>(path, { ...options, method: 'DELETE' })
};
