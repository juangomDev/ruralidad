import { normalizeApiBaseUrl, type ProblemDetails } from '@ruralidad/shared';
import { appEnv } from '../config/env';
import {
  SESSION_KEY,
  sessionStorageAdapter,
  type SessionStoreAdapter,
  type StoredSession,
} from './sessionStore';

export { SESSION_KEY, sessionStorageAdapter, type SessionStoreAdapter, type StoredSession };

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

export interface RequestOpts extends RequestInit {
  skipAuth?: boolean;
  timeoutMs?: number;
  _retry?: boolean;
}

/**
 * Cliente HTTP centralizado contra `monolith-backend` v2 con Bearer JWT (`sessionStorage`),
 * `credentials: 'include'`, decodificación RFC 7807, cola única de refresh 401
 * y cierre de sesión inmediato ante `401 SESSION_REVOKED` (política Zero-Secret).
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
      path.includes('/auth/login') ||
      path.includes('/auth/refresh') ||
      path.includes('/auth/logout')
    );
  }

  async refreshAccessToken(): Promise<string> {
    if (this.refreshPromise) return this.refreshPromise;

    this.refreshPromise = (async () => {
      const res = await fetch(this.resolveUrl('/auth/refresh'), {
        method: 'POST',
        credentials: 'include',
        headers: { Accept: 'application/json' },
      });

      if (!res.ok) {
        this.notifyUnauthorized();
        throw new ApiError('Su sesión ha expirado. Inicie sesión nuevamente.', 401, 'SESSION_EXPIRED');
      }

      const data = (await res.json()) as { token?: string; accessToken?: string };
      const nextToken = data.token || data.accessToken;
      if (!nextToken) {
        this.notifyUnauthorized();
        throw new ApiError('Respuesta de renovación de sesión inválida.', 401, 'SESSION_EXPIRED');
      }

      if (!this.sessionStore.getToken()) {
        throw new ApiError('Sesión cerrada durante la renovación.', 401, 'SESSION_CLEARED');
      }

      this.sessionStore.setToken(nextToken);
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

        if (res.status === 401 && !skipAuth && !this.isAuthRoute(path)) {
          if (apiError.code === 'SESSION_REVOKED') {
            this.notifyUnauthorized();
            throw apiError;
          }
          if (!_retry) {
            try {
              await this.refreshAccessToken();
              return await this.request<T>(path, { ...opts, _retry: true });
            } catch {
              throw apiError;
            }
          }
          this.notifyUnauthorized();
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
        if (res.status === 401) {
          if (apiErr.code === 'SESSION_REVOKED') {
            this.notifyUnauthorized();
            throw apiErr;
          }
          if (!retry) {
            await this.refreshAccessToken();
            return attempt(true);
          }
          this.notifyUnauthorized();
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

export const apiClient = new AnalystApiClient(appEnv.apiBaseUrl, sessionStorageAdapter);
