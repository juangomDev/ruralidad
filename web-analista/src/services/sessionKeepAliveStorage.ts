export interface KeepAliveCredentials {
  username: string;
  password: string;
}

/**
 * Claves de almacenamiento aisladas para el Panel de Analistas de Ruralidad
 * (no comparten sesión con `gestor-multimedia`).
 */
export const KEEP_ALIVE_KEYS = {
  REMEMBER_ME: 'ruralidad_remember_me',
  REMEMBERED_USERNAME: 'ruralidad_remembered_username',
  KEEP_ALIVE_CREDENTIALS: 'ruralidad_keep_alive_auth',
} as const;

function encodePayload(raw: string): string {
  try {
    const bytes = new TextEncoder().encode(raw);
    let binary = '';
    for (const b of bytes) {
      binary += String.fromCharCode(b);
    }
    return btoa(binary);
  } catch {
    return '';
  }
}

function decodePayload(encoded: string): string {
  try {
    const binary = atob(encoded);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    return new TextDecoder().decode(bytes);
  } catch {
    return '';
  }
}

/**
 * Lee si el analista eligió mantener su sesión iniciada (`true` por defecto, 1:1 con `gestor-multimedia`).
 */
export function getRememberMePreference(): boolean {
  try {
    const raw = localStorage.getItem(KEEP_ALIVE_KEYS.REMEMBER_ME);
    return raw !== 'false';
  } catch {
    return true;
  }
}

/**
 * Persiste la preferencia «Recuérdame». Si se desactiva (`false`), borra de inmediato
 * cualquier credencial de respaldo almacenada.
 */
export function setRememberMePreference(remember: boolean): void {
  try {
    localStorage.setItem(KEEP_ALIVE_KEYS.REMEMBER_ME, remember ? 'true' : 'false');
    if (!remember) {
      localStorage.removeItem(KEEP_ALIVE_KEYS.KEEP_ALIVE_CREDENTIALS);
    }
  } catch {
    // Entorno sin acceso a localStorage
  }
}

/**
 * Obtiene el último usuario recordado para pre-rellenar el formulario de login.
 */
export function getRememberedUsername(): string {
  try {
    return localStorage.getItem(KEEP_ALIVE_KEYS.REMEMBERED_USERNAME) || '';
  } catch {
    return '';
  }
}

/**
 * Guarda o limpia el último usuario recordado según la preferencia `remember`.
 */
export function saveRememberedUsername(username: string, remember: boolean): void {
  try {
    if (remember && username.trim()) {
      localStorage.setItem(KEEP_ALIVE_KEYS.REMEMBERED_USERNAME, username.trim());
    } else if (!remember) {
      localStorage.removeItem(KEEP_ALIVE_KEYS.REMEMBERED_USERNAME);
    }
  } catch {
    // Entorno restringido
  }
}

/**
 * Guarda las credenciales de respaldo para re-autenticación silenciosa cuando «Recuérdame»
 * está activo y la cookie `HttpOnly` de refresco no viaja (ej. pruebas cross-origin en localhost).
 */
export function saveKeepAliveCredentials(credentials: KeepAliveCredentials): void {
  if (!getRememberMePreference()) {
    clearKeepAliveCredentials();
    return;
  }
  try {
    const encoded = encodePayload(
      JSON.stringify({
        username: credentials.username.trim(),
        password: credentials.password,
      })
    );
    if (encoded) {
      localStorage.setItem(KEEP_ALIVE_KEYS.KEEP_ALIVE_CREDENTIALS, encoded);
    }
  } catch {
    // Entorno restringido
  }
}

/**
 * Lee las credenciales de respaldo cuando «Recuérdame» está activo.
 */
export function readKeepAliveCredentials(): KeepAliveCredentials | null {
  if (!getRememberMePreference()) return null;
  try {
    const raw = localStorage.getItem(KEEP_ALIVE_KEYS.KEEP_ALIVE_CREDENTIALS);
    if (!raw) return null;
    const decoded = decodePayload(raw);
    if (!decoded) return null;
    const parsed = JSON.parse(decoded) as Partial<KeepAliveCredentials>;
    if (
      typeof parsed.username === 'string' &&
      parsed.username.trim() &&
      typeof parsed.password === 'string' &&
      parsed.password
    ) {
      return { username: parsed.username, password: parsed.password };
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Elimina las credenciales de respaldo (invocado obligatoriamente al cerrar sesión manualmente).
 */
export function clearKeepAliveCredentials(): void {
  try {
    localStorage.removeItem(KEEP_ALIVE_KEYS.KEEP_ALIVE_CREDENTIALS);
  } catch {
    // Entorno restringido
  }
}
