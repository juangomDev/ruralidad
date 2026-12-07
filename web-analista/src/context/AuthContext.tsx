import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { apiClient, sessionStorageAdapter } from '../services/apiClient';
import { authService, type AuthUser } from '../services/authService';
import {
  decodeJwtExpMs,
  isTokenExpiringSoon,
  MAX_TIMEOUT_MS,
  TOKEN_REFRESH_SKEW_MS,
} from '../services/sessionExpiry';

const SESSION_EXPIRED_TEXT =
  'Tu sesión ha expirado. Inicia sesión nuevamente para continuar.';

interface AuthContextValue {
  user: AuthUser | null;
  checking: boolean;
  sessionExpiredMessage: string | null;
  clearSessionExpiredMessage: () => void;
  ensureFreshSession: () => Promise<boolean>;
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
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState<string | null>(null);
  const [tokenRevision, setTokenRevision] = useState(0);

  const expireLocally = useCallback(() => {
    sessionStorageAdapter.clearSession();
    setUser(null);
    setSessionExpiredMessage(SESSION_EXPIRED_TEXT);
  }, []);

  const ensureFreshSession = useCallback(async (): Promise<boolean> => {
    const token = sessionStorageAdapter.getToken();
    if (!token) {
      expireLocally();
      return false;
    }

    if (!isTokenExpiringSoon(token)) {
      return true;
    }

    try {
      await apiClient.refreshAccessToken();
      setTokenRevision((prev) => prev + 1);
      return true;
    } catch {
      expireLocally();
      return false;
    }
  }, [expireLocally]);

  useEffect(() => {
    sessionStorageAdapter.purgeLegacy();
    const unsub = apiClient.onUnauthorized(() => {
      setUser(null);
      setSessionExpiredMessage(SESSION_EXPIRED_TEXT);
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

  const userId = user?.id ?? null;

  useEffect(() => {
    if (!userId) return;

    let cancelled = false;
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const scheduleCheck = () => {
      if (timerId !== null) {
        clearTimeout(timerId);
        timerId = null;
      }
      const token = sessionStorageAdapter.getToken();
      const expMs = decodeJwtExpMs(token);
      if (expMs === null) return;

      const delay = Math.max(0, expMs - TOKEN_REFRESH_SKEW_MS - Date.now());
      const boundedDelay = Math.min(delay, MAX_TIMEOUT_MS);

      timerId = setTimeout(() => {
        timerId = null;
        if (cancelled) return;
        void ensureFreshSession().then((ok) => {
          if (ok && !cancelled) {
            scheduleCheck();
          }
        });
      }, boundedDelay);
    };

    scheduleCheck();

    const handleResume = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        return;
      }
      void ensureFreshSession().then((ok) => {
        if (ok && !cancelled) {
          scheduleCheck();
        }
      });
    };

    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('focus', handleResume);

    return () => {
      cancelled = true;
      if (timerId !== null) clearTimeout(timerId);
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('focus', handleResume);
    };
  }, [userId, tokenRevision, ensureFreshSession]);

  const clearSessionExpiredMessage = useCallback(() => {
    setSessionExpiredMessage(null);
  }, []);

  const login = useCallback(async (username: string, password: string) => {
    const session = await authService.login(username, password);
    setSessionExpiredMessage(null);
    setUser(session.user);
    setTokenRevision((prev) => prev + 1);
  }, []);

  const logout = useCallback(async () => {
    setSessionExpiredMessage(null);
    await authService.logout();
    setUser(null);
  }, []);

  const updateOwnProfile = useCallback(async (profile: Record<string, unknown>) => {
    const updated = await authService.updateOwnProfile(profile);
    setUser(updated);
    return updated;
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        checking,
        sessionExpiredMessage,
        clearSessionExpiredMessage,
        ensureFreshSession,
        login,
        logout,
        updateOwnProfile,
      }}
    >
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
