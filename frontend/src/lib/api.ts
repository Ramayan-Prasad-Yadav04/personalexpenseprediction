import { handleLocalApi } from './localEngine';

const TOKEN_KEY = 'artha_expense_jwt';

export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '');

// Automatically use local browser engine on static deployments (e.g. Vercel without VITE_API_BASE_URL)
const isLocalhost =
  typeof window !== 'undefined' &&
  (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1');

let forceLocalMode = !API_BASE_URL && !isLocalhost;

export function isUsingLocalMode(): boolean {
  return forceLocalMode;
}

export function getApiUrl(path: string): string {
  return `${API_BASE_URL}${path}`;
}

export function getStoredToken(): string | null {
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  if (forceLocalMode) {
    return handleLocalApi<T>(path, options);
  }

  const token = getStoredToken();
  const headers: Record<string, string> = {
    ...(options.headers as Record<string, string> | undefined),
  };

  if (!(options.body instanceof FormData) && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  if (token && token !== 'local-demo-token') {
    headers['Authorization'] = `Bearer ${token}`;
  }

  try {
    const res = await fetch(getApiUrl(path), {
      ...options,
      headers,
    });

    // If static hosting returns 405/404 (no backend connected), seamlessly switch to local mode
    if (res.status === 405 || (res.status === 404 && !API_BASE_URL)) {
      forceLocalMode = true;
      return handleLocalApi<T>(path, options);
    }

    if (res.status === 204) {
      return undefined as unknown as T;
    }

    const contentType = res.headers.get('content-type') || '';
    const data = contentType.includes('application/json') ? await res.json() : await res.text();

    if (!res.ok) {
      // On auth endpoints, fall back gracefully if user wants instant access without setup
      if (path.startsWith('/api/auth/') && !API_BASE_URL) {
        forceLocalMode = true;
        return handleLocalApi<T>(path, options);
      }
      const detail =
        typeof data === 'object' && data && 'detail' in data
          ? String((data as { detail: unknown }).detail)
          : `Request failed (${res.status})`;
      throw new ApiError(detail, res.status);
    }

    return data as T;
  } catch (err) {
    // If network unreachable (backend server offline/not deployed), fall back seamlessly to local engine
    if (err instanceof ApiError) {
      throw err;
    }
    forceLocalMode = true;
    return handleLocalApi<T>(path, options);
  }
}
