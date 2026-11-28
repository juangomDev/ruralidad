import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiClient, sessionStorageAdapter } from '../services/apiClient';
import { authService, type AuthUser } from '../services/authService';

interface AuthContextValue {
  user: AuthUser | null;
  checking: boolean;
  login: (username: string, password: string, rememberMe?: boolean) => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(() => sessionStorageAdapter.read()?.user ?? null);
  const [checking, setChecking] = useState<boolean>(() => Boolean(sessionStorageAdapter.read()));

  useEffect(() => {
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

  const login = useCallback(async (username: string, password: string, rememberMe?: boolean) => {
    const session = await authService.login(username, password, rememberMe);
    setUser(session.user);
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, checking, login, logout }}>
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
