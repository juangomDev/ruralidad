import { apiClient, sessionStorageAdapter, type StoredSession } from './apiClient';
import {
  clearKeepAliveCredentials,
  getRememberMePreference,
  saveKeepAliveCredentials,
  saveRememberedUsername,
  setRememberMePreference,
} from './sessionKeepAliveStorage';

export interface AuthUser {
  id: string;
  username: string;
  role: string;
}

export const authService = {
  async login(username: string, password: string, rememberMe?: boolean): Promise<StoredSession> {
    if (rememberMe !== undefined) {
      setRememberMePreference(rememberMe);
    }

    const trimmedUser = username.trim();
    const res = await apiClient.request<{
      token?: string;
      accessToken?: string;
      refreshToken?: string;
      user: AuthUser;
    }>('/api/v1/auth/login', {
      method: 'POST',
      skipAuth: true,
      credentials: 'include',
      body: JSON.stringify({ username: trimmedUser, password }),
    });

    const token = res.token || res.accessToken;
    if (!token || !res.user) {
      throw new Error('Respuesta de autenticación incompleta.');
    }

    const remember = getRememberMePreference();
    saveRememberedUsername(trimmedUser, remember);
    if (remember) {
      saveKeepAliveCredentials({ username: trimmedUser, password });
    } else {
      clearKeepAliveCredentials();
    }

    const session: StoredSession = {
      token,
      ...(res.refreshToken ? { refreshToken: res.refreshToken } : {}),
      user: res.user,
    };
    sessionStorageAdapter.write(session);
    return session;
  },

  async verifySession(): Promise<AuthUser | null> {
    const existing = sessionStorageAdapter.read();
    if (!existing) return null;
    try {
      const res = await apiClient.request<{ user: AuthUser }>('/api/v1/auth/me', { method: 'GET' });
      if (res?.user) {
        const latest = sessionStorageAdapter.read();
        if (latest) {
          sessionStorageAdapter.write({ ...latest, user: res.user });
        }
        return res.user;
      }
      return null;
    } catch {
      sessionStorageAdapter.clearSession();
      return null;
    }
  },

  async logout(): Promise<void> {
    const token = sessionStorageAdapter.getToken();
    clearKeepAliveCredentials();
    sessionStorageAdapter.clearSession();

    if (!token) return;
    try {
      await apiClient.request('/api/v1/auth/logout', {
        method: 'POST',
        skipAuth: true,
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // Sesión local ya fue limpiada aunque el servidor no responda
    }
  },
};
