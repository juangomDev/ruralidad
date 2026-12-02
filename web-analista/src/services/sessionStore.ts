export interface StoredSession {
  token: string;
  user: { id: string; username: string; role: string };
}

export interface SessionStoreAdapter {
  getToken: () => string | null;
  setToken: (token: string) => void;
  clearSession: () => void;
}

export const SESSION_KEY = 'ruralidad_analyst_session_v2';

const LEGACY_LOCAL_KEYS = [
  'ruralidad_keep_alive_auth',
  'ruralidad_remember_me',
  'ruralidad_remembered_username',
  'ruralidad_analyst_session_v1',
] as const;

let cachedSession: StoredSession | null | undefined;
let listenersAttached = false;

function ensureStorageListeners(): void {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;

  window.addEventListener('storage', (event) => {
    if (event.key === SESSION_KEY || event.key === null) {
      cachedSession = undefined;
    }
  });
}

/**
 * Elimina cualquier clave heredada de `localStorage` que pudiera contener credenciales o tokens
 * de versiones anteriores (política Zero-Secret).
 */
export function purgeLegacyAuthStorage(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    for (const key of LEGACY_LOCAL_KEYS) {
      localStorage.removeItem(key);
    }
  } catch {
    // Entorno sin acceso a localStorage
  }
}

/**
 * Almacén de sesión Zero-Secret:
 * - Persiste únicamente `accessToken` + perfil mínimo del usuario en `sessionStorage`.
 * - Nunca escribe contraseñas, `refreshToken` ni secretos en `localStorage` ni `sessionStorage`.
 */
export const sessionStorageAdapter = {
  purgeLegacy(): void {
    purgeLegacyAuthStorage();
  },

  read(): StoredSession | null {
    ensureStorageListeners();
    if (cachedSession !== undefined) return cachedSession;
    try {
      if (typeof sessionStorage !== 'undefined') {
        const raw = sessionStorage.getItem(SESSION_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<StoredSession>;
          if (typeof parsed?.token === 'string' && parsed.token && parsed.user?.id) {
            cachedSession = { token: parsed.token, user: parsed.user };
            return cachedSession;
          }
        }
      }
      cachedSession = null;
    } catch {
      cachedSession = null;
    }
    return cachedSession;
  },

  write(session: StoredSession | null): void {
    ensureStorageListeners();
    if (!session) {
      cachedSession = null;
      try {
        if (typeof sessionStorage !== 'undefined') {
          sessionStorage.removeItem(SESSION_KEY);
        }
      } catch {
        // Entorno sin acceso a sessionStorage
      }
      return;
    }

    const sanitized: StoredSession = {
      token: session.token,
      user: {
        id: session.user.id,
        username: session.user.username,
        role: session.user.role,
      },
    };
    cachedSession = sanitized;
    try {
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem(SESSION_KEY, JSON.stringify(sanitized));
      }
    } catch {
      // Entorno sin acceso a sessionStorage
    }
  },

  getToken(): string | null {
    return this.read()?.token ?? null;
  },

  setToken(token: string): void {
    const current = this.read();
    if (!current) return;
    this.write({ ...current, token });
  },

  clearSession(): void {
    this.write(null);
  },
};
