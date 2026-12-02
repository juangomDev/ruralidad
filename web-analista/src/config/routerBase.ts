export const DEFAULT_BASE_PATH = '/ruralidad/';

/**
 * Normaliza `VITE_BASE_PATH` para Vite (`/` o `/ruralidad/` con barra inicial y final).
 */
export function normalizeViteBase(raw?: string): string {
  const trimmed = (raw ?? '').trim();
  if (!trimmed || trimmed === '/') return '/';
  const clean = trimmed.replace(/^\/+|\/+$/g, '');
  return clean ? `/${clean}/` : '/';
}

/**
 * Normaliza el `basename` para React Router v7 (sin barra final: `/ruralidad` o `undefined` si es raíz).
 */
export function normalizeRouterBasename(raw?: string): string | undefined {
  const viteBase = normalizeViteBase(raw);
  if (viteBase === '/') return undefined;
  return viteBase.slice(0, -1);
}

/**
 * Calcula redirección 302 de `/ruralidad` (sin barra final) → `/ruralidad/` preservando querystring.
 */
export function computeSubpathRedirect(url: string | undefined, base: string): string | null {
  if (!url || base === '/') return null;
  const noSlash = base.replace(/\/+$/, '');
  const qIndex = url.indexOf('?');
  const pathname = qIndex === -1 ? url : url.slice(0, qIndex);
  const query = qIndex === -1 ? '' : url.slice(qIndex);
  if (pathname === noSlash) {
    return `${noSlash}/${query}`;
  }
  return null;
}
