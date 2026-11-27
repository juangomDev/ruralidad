/**
 * Preferencia de tema elegida por el usuario (`light`, `dark` o seguir al sistema).
 */
export type ThemePreference = 'light' | 'dark' | 'system';

/**
 * Tema efectivo aplicado al DOM mediante `<html data-theme>`.
 */
export type ResolvedTheme = 'light' | 'dark';

/**
 * Clave de almacenamiento compartida con `gestor-multimedia` y con el script anti-parpadeo
 * de `index.html`, manteniendo sincronizada la preferencia en todo el dominio.
 */
export const THEME_STORAGE_KEY = 'boveda_theme';

const memoryCache = new Map<string, string | null>();
let listenersAttached = false;

function ensureCacheListeners(): void {
  if (listenersAttached || typeof window === 'undefined') return;
  listenersAttached = true;

  window.addEventListener('storage', (event) => {
    if (event.key) memoryCache.delete(event.key);
    else memoryCache.clear();
  });

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') {
        memoryCache.clear();
      }
    });
  }
}

/**
 * Lee la preferencia de tema desde caché en memoria (`Map`) con respaldo en `localStorage`.
 */
export function readStoredTheme(): ThemePreference {
  ensureCacheListeners();
  try {
    if (!memoryCache.has(THEME_STORAGE_KEY)) {
      memoryCache.set(THEME_STORAGE_KEY, localStorage.getItem(THEME_STORAGE_KEY));
    }
    const raw = memoryCache.get(THEME_STORAGE_KEY);
    if (raw === 'light' || raw === 'dark' || raw === 'system') return raw;
    return 'system';
  } catch {
    return 'system';
  }
}

/**
 * Persiste la preferencia de tema en `localStorage` y actualiza la caché en memoria.
 */
export function writeStoredTheme(preference: ThemePreference): void {
  ensureCacheListeners();
  memoryCache.set(THEME_STORAGE_KEY, preference);
  try {
    localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Entorno sin acceso a localStorage
  }
}

/**
 * Limpia la caché en memoria del tema (útil en pruebas unitarias).
 */
export function resetThemeStorageCache(): void {
  memoryCache.clear();
}

/**
 * Detecta la preferencia de color del sistema operativo actual.
 */
export function getSystemTheme(): ResolvedTheme {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return 'light';
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
