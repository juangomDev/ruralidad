import { apiClient, sessionStorageAdapter, type StoredSession } from './apiClient';

export interface AuthUser {
  id: string;
  username: string;
  role: string;
  isActive?: boolean;
  profile?: Record<string, unknown> | null;
}

export const authService = {
  async login(username: string, password: string): Promise<StoredSession> {
    const trimmedUser = username.trim();
    const res = await apiClient.request<{
      token?: string;
      accessToken?: string;
      user: AuthUser;
    }>('/auth/login', {
      method: 'POST',
      skipAuth: true,
      credentials: 'include',
      body: JSON.stringify({ username: trimmedUser, password }),
    });

    const token = res.token || res.accessToken;
    if (!token || !res.user) {
      throw new Error('Respuesta de autenticación incompleta.');
    }

    const session: StoredSession = { token, user: res.user };
    sessionStorageAdapter.write(session);
    return session;
  },

  async verifySession(): Promise<AuthUser | null> {
    const existing = sessionStorageAdapter.read();
    if (!existing) return null;
    try {
      const res = await apiClient.request<{ user: AuthUser }>('/auth/me', { method: 'GET' });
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
    sessionStorageAdapter.clearSession();

    if (!token) return;
    try {
      await apiClient.request('/auth/logout', {
        method: 'POST',
        skipAuth: true,
        credentials: 'include',
        headers: { Authorization: `Bearer ${token}` },
      });
    } catch {
      // Sesión local ya fue limpiada aunque el servidor no responda
    }
  },

  async updateOwnProfile(profile: Record<string, unknown>): Promise<AuthUser> {
    const res = await apiClient.request<{ user: AuthUser }>('/auth/profile', {
      method: 'PATCH',
      body: JSON.stringify({ profile }),
    });
    if (!res?.user) {
      throw new Error('No se pudo actualizar el perfil de usuario.');
    }
    const latest = sessionStorageAdapter.read();
    if (latest) {
      sessionStorageAdapter.write({ ...latest, user: res.user });
    }
    return res.user;
  },

  async listCollaborators(): Promise<AuthUser[]> {
    const res = await apiClient.request<{ users?: AuthUser[] }>(
      '/users?role=COLLABORATOR&limit=100',
      { method: 'GET' }
    );
    return Array.isArray(res?.users) ? res.users : [];
  },

  async updateUserProfile(
    userId: string,
    profile: Record<string, unknown> | null
  ): Promise<AuthUser> {
    const res = await apiClient.request<{ user: AuthUser }>(`/users/${userId}/profile`, {
      method: 'PATCH',
      body: JSON.stringify({ profile }),
    });
    if (!res?.user) {
      throw new Error('No se pudo actualizar el perfil del colaborador.');
    }
    return res.user;
  },
};
