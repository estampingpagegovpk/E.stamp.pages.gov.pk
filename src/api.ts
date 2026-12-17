const TAB_TOKEN_KEY = 'estamp_tab_session_token';

function readTabToken(): string | null {
  try {
    return typeof window !== 'undefined' ? window.sessionStorage.getItem(TAB_TOKEN_KEY) : null;
  } catch {
    return null;
  }
}

let inMemoryToken: string | null = readTabToken();
let unauthorizedHandler: (() => void) | null = null;

export function setOnUnauthorized(handler: (() => void) | null) {
  unauthorizedHandler = handler;
}

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
  try {
    if (typeof window !== 'undefined') {
      if (token) {
        window.sessionStorage.setItem(TAB_TOKEN_KEY, token);
      } else {
        window.sessionStorage.removeItem(TAB_TOKEN_KEY);
      }
    }
  } catch {
    // ignore storage restriction
  }
}

export function getAuthToken(): string | null {
  if (!inMemoryToken) {
    inMemoryToken = readTabToken();
  }
  return inMemoryToken;
}

export async function apiFetch<T>(
  url: string,
  options: RequestInit = {},
): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(options.headers || {});
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  headers.set('X-Requested-With', 'XMLHttpRequest');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(url, {
    ...options,
    headers,
    credentials: 'include',
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401 && token && !url.startsWith('/api/auth/login')) {
      setAuthToken(null);
      unauthorizedHandler?.();
    }
    throw new Error(
      typeof data?.error === 'string' ? data.error : `Request failed (${res.status})`,
    );
  }
  return data as T;
}
