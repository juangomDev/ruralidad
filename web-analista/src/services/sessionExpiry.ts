/** Margen de anticipación (60 s) para renovar el accessToken antes de su vencimiento exacto. */
export const TOKEN_REFRESH_SKEW_MS = 60_000;

/** Límite seguro de `setTimeout` (~24.8 días) para evitar desbordamiento de 32 bits. */
export const MAX_TIMEOUT_MS = 2_147_483_647;

/**
 * Decodifica el claim `exp` de un JWT en milisegundos epoch sin verificar firma
 * (la validación criptográfica siempre la ejecuta el backend).
 * Retorna `null` si el token no tiene formato JWT o no incluye `exp` numérico.
 */
export function decodeJwtExpMs(token: string | null | undefined): number | null {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;

  try {
    const base64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (base64.length % 4)) % 4;
    const padded = base64 + '='.repeat(padLen);
    const decoded = atob(padded);
    const payload = JSON.parse(decoded) as { exp?: unknown };
    if (typeof payload.exp !== 'number' || !Number.isFinite(payload.exp)) {
      return null;
    }
    return payload.exp * 1000;
  } catch {
    return null;
  }
}

/**
 * Indica si un JWT ya venció o vencerá dentro de `skewMs`.
 * Si el token no tiene `exp` decodificable, retorna `false` para no provocar bucles de refresh.
 */
export function isTokenExpiringSoon(
  token: string | null | undefined,
  skewMs: number = TOKEN_REFRESH_SKEW_MS,
  nowMs: number = Date.now()
): boolean {
  const expMs = decodeJwtExpMs(token);
  if (expMs === null) return false;
  return expMs - nowMs <= skewMs;
}
