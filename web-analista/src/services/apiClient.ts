import { normalizeApiBaseUrl, type ProblemDetails } from '@ruralidad/shared';
import { appEnv } from '../config/env';
import {
  clearKeepAliveCredentials,
  getRememberMePreference,
  readKeepAliveCredentials,
} from './sessionKeepAliveStorage';

export class ApiError extends Error {
  readonly status: number;
  readonly code?: string;
  readonly detail: string;

  constructor(detail: string, status: number, code?: string) {
    super(detail);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

export interface StoredSession {
  token: string;
  refreshToken?: string;
  user: { id: string; username: string; role: string };
}

export interface SessionStoreAdapter {
  getToken: () => string | null;
  getRefreshToken?: () => string | null;
  setToken: (token: string, refreshToken?: string) => void;
  clearSession: () => void;
}

export interface RequestOpts extends RequestInit {
  skipAuth?: boolean;
  timeoutMs?: number;
  _retry?: boolean;
}

/**
 * Cliente HTTP centralizado contra monolith-backend con Bearer JWT,
 * `credentials: 'include'`, decodificación RFC 7807, cola única de refresh 401
 * y respaldo keep-alive cuando «Recuérdame» está activo (1:1 con `gestor-multimedia`).
 */
export class AnalystApiClient {
  private readonly baseUrl: string;
  private readonly sessionStore: SessionStoreAdapter;
  private refreshPromise: Promise<string> | null = null;
  private readonly unauthorizedListeners = new Set<() => void>();

  constructor(baseUrl: string, sessionStore: SessionStoreAdapter) {
    this.baseUrl = normalizeApiBaseUrl(baseUrl);
    this.sessionStore = sessionStore;
  }

  onUnauthorized(listener: () => void): () => void {
    this.unauthorizedListeners.add(listener);
    return () => this.unauthorizedListeners.delete(listener);
  }

  resolveUrl(path: string): string {
    if (/^https?:\/\//i.test(path)) return path;
    const cleanPath = path.startsWith('/') ? path : `/${path}`;
    return `${this.baseUrl}${cleanPath}`;
  }

  private notifyUnauthorized(): void {
    this.sessionStore.clearSession();
    this.unauthorizedListeners.forEach((cb) => cb());
  }

  private isAuthRoute(path: string): boolean {
    return (
      path.includes('/api/v1/auth/login') ||
      path.includes('/api/v1/auth/refresh') ||
      path.includes('/api/v1/auth/logout')
    );
  }

  async refreshAccessToken(): Promise<string> {
    if (this.refreshPromise) return this.refreshPromise;

    this.refreshPromise = (async () => {
      const refreshHeaders: Record<string, string> = { Accept: 'application/json' };
      const storedRefreshToken = this.sessionStore.getRefreshToken?.();
      if (storedRefreshToken) {
        refreshHeaders['x-refresh-token'] = storedRefreshToken;
      }

      let res = await fetch(this.resolveUrl('/api/v1/auth/refresh'), {
        method: 'POST',
        credentials: 'include',
        headers: refreshHeaders,
      });

      if (!res.ok && this.sessionStore.getToken()) {
        const keepAlive = readKeepAliveCredentials();
        if (keepAlive) {
          const silentLoginRes = await fetch(this.resolveUrl('/api/v1/auth/login'), {
            method: 'POST',
            credentials: 'include',
            headers: {
              Accept: 'application/json',
              'Content-Type': 'application/json',
            },
            body: JSON.stringify(keepAlive),
          });
          if (silentLoginRes.ok) {
            res = silentLoginRes;
          } else if (silentLoginRes.status === 401 || silentLoginRes.status === 403) {
            clearKeepAliveCredentials();
          }
        }
      }

      if (!res.ok) {
        this.notifyUnauthorized();
        throw new ApiError('Su sesión ha expirado. Inicie sesión nuevamente.', 401, 'SESSION_EXPIRED');
      }

      const data = (await res.json()) as {
        token?: string;
        accessToken?: string;
        refreshToken?: string;
      };
      const nextToken = data.token || data.accessToken;
      if (!nextToken) {
        this.notifyUnauthorized();
        throw new ApiError('Respuesta de renovación de sesión inválida.', 401, 'SESSION_EXPIRED');
      }

      // Evita resucitar la sesión si el usuario cerró sesión mientras el refresh estaba en vuelo
      if (!this.sessionStore.getToken()) {
        throw new ApiError('Sesión cerrada durante la renovación.', 401, 'SESSION_CLEARED');
      }

      this.sessionStore.setToken(nextToken, data.refreshToken);
      return nextToken;
    })().finally(() => {
      this.refreshPromise = null;
    });

    return this.refreshPromise;
  }

  private async parseError(res: Response): Promise<ApiError> {
    const raw = await res.text().catch(() => '');
    let problem: ProblemDetails = {};
    try {
      if (raw) problem = JSON.parse(raw) as ProblemDetails;
    } catch {
      // Respuesta no JSON
    }
    const detail =
      problem.detail ||
      problem.message ||
      problem.title ||
      `Error del servidor (HTTP ${res.status})`;
    return new ApiError(detail, res.status, problem.code);
  }

  async request<T>(path: string, opts: RequestOpts = {}): Promise<T> {
    const { skipAuth, timeoutMs = 20_000, _retry, headers: customHeaders, ...init } = opts;
    const headers = new Headers(customHeaders);
    headers.set('Accept', 'application/json');

    const token = !skipAuth ? this.sessionStore.getToken() : null;
    if (token) {
      headers.set('Authorization', `Bearer ${token}`);
    }
    if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(this.resolveUrl(path), {
        ...init,
        credentials: opts.credentials ?? (skipAuth ? 'omit' : 'include'),
        headers,
        signal: init.signal ?? controller.signal,
      });

      if (!res.ok) {
        const apiError = await this.parseError(res);

        if (res.status === 401 && !skipAuth && !_retry && !this.isAuthRoute(path)) {
          try {
            await this.refreshAccessToken();
            return await this.request<T>(path, { ...opts, _retry: true });
          } catch {
            throw apiError;
          }
        }
        throw apiError;
      }

      if (res.status === 204) return undefined as T;
      return (await res.json()) as T;
    } catch (err: unknown) {
      if (err instanceof ApiError) throw err;
      throw new ApiError(
        'No se pudo conectar con el servidor. Verifique la conexión de red.',
        0,
        'NETWORK_ERROR'
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async download(path: string, fallbackName: string): Promise<{ blob: Blob; filename: string }> {
    const attempt = async (retry: boolean): Promise<{ blob: Blob; filename: string }> => {
      const headers = new Headers();
      const token = this.sessionStore.getToken();
      if (token) headers.set('Authorization', `Bearer ${token}`);

      const res = await fetch(this.resolveUrl(path), {
        method: 'GET',
        credentials: 'include',
        headers,
      });

      if (!res.ok) {
        const apiErr = await this.parseError(res);
        if (res.status === 401 && !retry) {
          await this.refreshAccessToken();
          return attempt(true);
        }
        throw apiErr;
      }

      const disposition = res.headers.get('content-disposition') || '';
      const match = /filename\*?=(?:UTF-8''|")?([^";]+)/i.exec(disposition);
      const filename = match?.[1] ? decodeURIComponent(match[1].replace(/"/g, '')) : fallbackName;
      const blob = await res.blob();
      return { blob, filename };
    };

    return attempt(false);
  }
}

export const SESSION_KEY = 'ruralidad_analyst_session_v1';

let cachedSession: StoredSession | null | undefined;
let storageListenersAttached = false;

function ensureSessionStorageListeners(): void {
  if (storageListenersAttached || typeof window === 'undefined') return;
  storageListenersAttached = true;

  window.addEventListener('storage', (event) => {
    if (event.key === SESSION_KEY || event.key === null) {
      cachedSession = undefined;
    }
  });
}

export const sessionStorageAdapter = {
  resetCache(): void {
    cachedSession = undefined;
  },
  read(): StoredSession | null {
    ensureSessionStorageListeners();
    if (cachedSession !== undefined) return cachedSession;
    try {
      const rawLocal = localStorage.getItem(SESSION_KEY);
      if (rawLocal) {
        cachedSession = JSON.parse(rawLocal) as StoredSession;
        return cachedSession;
      }
      if (typeof sessionStorage !== 'undefined') {
        const rawTab = sessionStorage.getItem(SESSION_KEY);
        if (rawTab) {
          cachedSession = JSON.parse(rawTab) as StoredSession;
          return cachedSession;
        }
      }
      cachedSession = null;
    } catch {
      cachedSession = null;
    }
    return cachedSession;
  },
  write(session: StoredSession | null): void {
    ensureSessionStorageListeners();
    cachedSession = session;
    if (!session) {
      try {
        localStorage.removeItem(SESSION_KEY);
      } catch {
        // Sin acceso a localStorage
      }
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.removeItem(SESSION_KEY);
        }
      } catch {
        // Sin acceso a sessionStorage
      }
      return;
    }

    const serialized = JSON.stringify(session);
    if (getRememberMePreference()) {
      try {
        localStorage.setItem(SESSION_KEY, serialized);
      } catch {
        // Sin acceso a localStorage
      }
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.removeItem(SESSION_KEY);
        }
      } catch {
        // Sin acceso a sessionStorage
      }
    } else {
      try {
        localStorage.removeItem(SESSION_KEY);
      } catch {
        // Sin acceso a localStorage
      }
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.setItem(SESSION_KEY, serialized);
        }
      } catch {
        // Sin acceso a sessionStorage
      }
    }
  },
  getToken(): string | null {
    return this.read()?.token ?? null;
  },
  getRefreshToken(): string | null {
    return this.read()?.refreshToken ?? null;
  },
  setToken(token: string, refreshToken?: string): void {
    const current = this.read();
    if (!current) return;
    this.write({
      ...current,
      token,
      ...(refreshToken ? { refreshToken } : {}),
    });
  },
  clearSession(): void {
    this.write(null);
  },
};

export const apiClient = new AnalystApiClient(appEnv.apiBaseUrl, sessionStorageAdapter);
