import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiClient, sessionStorageAdapter } from '../services/apiClient';
import { authService, type AuthUser } from '../services/authService';

interface AuthContextValue {
  user: AuthUser | null;
  checking: boolean;
  login: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  updateOwnProfile: (profile: Record<string, unknown>) => Promise<AuthUser>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => {
    sessionStorageAdapter.purgeLegacy();
    return sessionStorageAdapter.read()?.user ?? null;
  });
  const [checking, setChecking] = useState<boolean>(() => Boolean(sessionStorageAdapter.read()));

  useEffect(() => {
    sessionStorageAdapter.purgeLegacy();
    const unsub = apiClient.onUnauthorized(() => {
      setUser(null);
    });

    if (!sessionStorageAdapter.read()) {
      setChecking(false);
      return unsub;
    }

    void authService.verifySession().then((verified) => {
      setUser(verified);
      setChecking(false);
    });

    return unsub;
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const session = await authService.login(username, password);
    setUser(session.user);
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    setUser(null);
  }, []);

  const updateOwnProfile = useCallback(async (profile: Record<string, unknown>) => {
    const updated = await authService.updateOwnProfile(profile);
    setUser(updated);
    return updated;
  }, []);

  return (
    <AuthContext.Provider value={{ user, checking, login, logout, updateOwnProfile }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth debe usarse dentro de AuthProvider');
  return ctx;
}

/** Variante tolerante para componentes que pueden montarse en vistas aisladas sin AuthProvider. */
export function useOptionalAuth(): AuthContextValue | null {
  return useContext(AuthContext);
}
