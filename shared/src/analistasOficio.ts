import { getIneStateByCode, padStateCode } from './ineStates.js';
import { DEFAULT_SEDE_CENTRAL_CODE, deriveAnalystInitials, normalizeAnalystInitials } from './oficioPdf.js';

/** Nombre canónico del archivo/tabla JSON en la carpeta `solicitudes` de monolith-backend. */
export const DEFAULT_ANALISTAS_CONFIG_TABLE_NAME = 'analistas-oficio.json';

/** ShortCode opcional por defecto de `analistas-oficio.json` (se descubre por nombre si está vacío). */
export const DEFAULT_ANALISTAS_CONFIG_SHORT_CODE = '';

/** Perfil de analista almacenado en `User.profile` (JSONB) de monolith-backend. */
export interface AnalystUserProfile {
  fullName: string;
  initials: string;
  entityCode: string;
  registeredAt: string;
}

/**
 * Extrae y valida el perfil de analista desde `User.profile` (acepta camelCase o snake_case).
 * Devuelve `null` si faltan iniciales o código de entidad válidos.
 */
export function parseAnalystProfile(
  raw: Record<string, unknown> | null | undefined
): AnalystUserProfile | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rawInitials = String(raw.initials ?? raw.iniciales ?? '').trim();
  const initials = normalizeAnalystInitials(rawInitials);
  const rawEntity = String(raw.entityCode ?? raw.codigo_entidad ?? raw.codigoEntidad ?? '').trim();
  const padded = padStateCode(rawEntity);
  if (initials.length < 2 || !padded || !getIneStateByCode(padded)) {
    return null;
  }
  const fullName = String(raw.fullName ?? raw.nombre_completo ?? raw.nombreCompleto ?? '').trim();
  const registeredAt = String(raw.registeredAt ?? raw.registrado_en ?? '').trim();
  return {
    fullName,
    initials,
    entityCode: padded,
    registeredAt,
  };
}

/** Perfil inmutable (para colaboradores) registrado en `analistas-oficio.json`. */
export interface AnalistaOficioRecord {
  user_id: string;
  username: string;
  nombre_completo: string;
  iniciales: string;
  codigo_entidad: string;
  registrado_en: string;
}

/**
 * Sugiere iniciales en minúsculas (2–4 letras) a partir del nombre y apellido del analista.
 * Ej.: `"María Elena Pérez"` → `"mp"`, `"Juan"` → `"ju"`.
 */
export function deriveInitialsFromFullName(fullName: string, fallbackUsername?: string | null): string {
  const tokens = (fullName || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-zA-Z]/g, ''))
    .filter(Boolean);

  if (tokens.length >= 2) {
    const first = tokens[0][0] ?? '';
    const last = tokens[tokens.length - 1][0] ?? '';
    const combined = normalizeAnalystInitials(`${first}${last}`);
    if (combined.length >= 2) return combined;
  }
  if (tokens.length === 1 && tokens[0].length >= 2) {
    return normalizeAnalystInitials(tokens[0].slice(0, 2));
  }
  return deriveAnalystInitials(fallbackUsername);
}

function normalizeEntityCode(raw: unknown): string {
  const padded = padStateCode(String(raw ?? '').trim());
  return padded && getIneStateByCode(padded) ? padded : DEFAULT_SEDE_CENTRAL_CODE;
}

/**
 * Normaliza y deduplica las filas crudas de `analistas-oficio.json` (por `user_id` o `username`).
 */
export function normalizeAnalistasCatalog(
  rows?: readonly Record<string, unknown>[] | null
): AnalistaOficioRecord[] {
  if (!Array.isArray(rows)) return [];
  const byKey = new Map<string, AnalistaOficioRecord>();

  for (const raw of rows) {
    if (!raw || typeof raw !== 'object') continue;
    const userId = String(raw.user_id ?? raw.userId ?? '').trim();
    const username = String(raw.username ?? '').trim();
    if (!userId && !username) continue;

    const nombreCompleto = String(raw.nombre_completo ?? raw.nombreCompleto ?? '').trim();
    const iniciales =
      normalizeAnalystInitials(String(raw.iniciales ?? '')) ||
      deriveInitialsFromFullName(nombreCompleto, username);
    const codigoEntidad = normalizeEntityCode(raw.codigo_entidad ?? raw.codigoEntidad);
    const registradoEn = String(raw.registrado_en ?? raw.registradoEn ?? '').trim() || new Date().toISOString();

    const key = (userId || username).toLowerCase();
    byKey.set(key, {
      user_id: userId,
      username,
      nombre_completo: nombreCompleto || username,
      iniciales,
      codigo_entidad: codigoEntidad,
      registrado_en: registradoEn,
    });
  }

  return Array.from(byKey.values()).sort((a, b) =>
    a.username.localeCompare(b.username, 'es', { sensitivity: 'base' })
  );
}

/**
 * Busca el perfil de un analista por `userId` (prioritario) o `username` (case-insensitive).
 */
export function findAnalistaProfile(
  records: readonly AnalistaOficioRecord[] | null | undefined,
  lookup: { userId?: string | null; username?: string | null }
): AnalistaOficioRecord | null {
  if (!Array.isArray(records) || records.length === 0) return null;
  const targetId = (lookup.userId ?? '').trim().toLowerCase();
  const targetUser = (lookup.username ?? '').trim().toLowerCase();

  if (targetId) {
    const byId = records.find((r) => r.user_id && r.user_id.trim().toLowerCase() === targetId);
    if (byId) return byId;
  }
  if (targetUser) {
    const byUser = records.find(
      (r) => r.username && r.username.trim().toLowerCase() === targetUser
    );
    if (byUser) return byUser;
  }
  return null;
}

/**
 * Inserta o actualiza un registro de analista en el catálogo de forma inmutable.
 */
export function upsertAnalistaInCatalog(
  records: readonly AnalistaOficioRecord[],
  nextRecord: AnalistaOficioRecord
): AnalistaOficioRecord[] {
  const targetId = nextRecord.user_id.trim().toLowerCase();
  const targetUser = nextRecord.username.trim().toLowerCase();
  const sanitized: AnalistaOficioRecord = {
    user_id: nextRecord.user_id.trim(),
    username: nextRecord.username.trim(),
    nombre_completo: nextRecord.nombre_completo.trim() || nextRecord.username.trim(),
    iniciales:
      normalizeAnalystInitials(nextRecord.iniciales) ||
      deriveInitialsFromFullName(nextRecord.nombre_completo, nextRecord.username),
    codigo_entidad: normalizeEntityCode(nextRecord.codigo_entidad),
    registrado_en: nextRecord.registrado_en || new Date().toISOString(),
  };

  const filtered = records.filter((r) => {
    const sameId = targetId && r.user_id.trim().toLowerCase() === targetId;
    const sameUser = targetUser && r.username.trim().toLowerCase() === targetUser;
    return !sameId && !sameUser;
  });

  return [...filtered, sanitized].sort((a, b) =>
    a.username.localeCompare(b.username, 'es', { sensitivity: 'base' })
  );
}
