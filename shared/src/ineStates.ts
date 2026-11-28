import type { DptNode } from './types.js';

export interface IneStateEntry {
  code: string;
  name: string;
  aliases?: string[];
}

/**
 * Catálogo oficial INE de las 25 entidades federales de Venezuela
 * sincronizado con la tabla DPT en producción (/t/LbSczxHwXc).
 */
export const INE_STATES: readonly IneStateEntry[] = [
  { code: '01', name: 'Distrito Capital' },
  { code: '02', name: 'Amazonas' },
  { code: '03', name: 'Anzoátegui' },
  { code: '04', name: 'Apure' },
  { code: '05', name: 'Aragua' },
  { code: '06', name: 'Barinas' },
  { code: '07', name: 'Bolívar' },
  { code: '08', name: 'Carabobo' },
  { code: '09', name: 'Cojedes' },
  { code: '10', name: 'Delta Amacuro' },
  { code: '11', name: 'Falcón' },
  { code: '12', name: 'Guárico' },
  { code: '13', name: 'Lara' },
  { code: '14', name: 'Mérida' },
  { code: '15', name: 'Miranda' },
  { code: '16', name: 'Monagas' },
  { code: '17', name: 'Nueva Esparta' },
  { code: '18', name: 'Portuguesa' },
  { code: '19', name: 'Sucre' },
  { code: '20', name: 'Táchira' },
  { code: '21', name: 'Trujillo' },
  { code: '22', name: 'Yaracuy' },
  { code: '23', name: 'Zulia' },
  { code: '24', name: 'La Guaira', aliases: ['Vargas', 'Estado La Guaira'] },
  { code: '25', name: 'Dependencias', aliases: ['Dependencias Federales'] },
] as const;

/** Normaliza texto para comparación sin acentos, espacios extra ni mayúsculas. */
export function normalizeGeoName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ');
}

const STATE_CODE_BY_NORM_NAME = new Map<string, string>();
const STATE_BY_CODE = new Map<string, IneStateEntry>();

for (const st of INE_STATES) {
  STATE_BY_CODE.set(st.code, st);
  STATE_CODE_BY_NORM_NAME.set(normalizeGeoName(st.name), st.code);
  for (const alias of st.aliases ?? []) {
    STATE_CODE_BY_NORM_NAME.set(normalizeGeoName(alias), st.code);
  }
}

/** Formatea un código numérico o texto de estado a 2 dígitos ("1" -> "01"). */
export function padStateCode(raw: string | number): string | null {
  const digits = String(raw).replace(/\D/g, '');
  if (!digits) return null;
  const num = Number.parseInt(digits, 10);
  if (Number.isNaN(num) || num < 1 || num > 99) return null;
  return String(num).padStart(2, '0');
}

/**
 * Resuelve el código INE de 2 dígitos para un nombre de estado,
 * consultando primero los nodos cargados desde la tabla DPT y usando el catálogo estático como respaldo.
 */
export function resolveIneStateCode(
  stateName: string | undefined | null,
  dptStates?: readonly DptNode[]
): string | null {
  if (!stateName || !stateName.trim()) return null;
  const norm = normalizeGeoName(stateName);

  if (dptStates && dptStates.length > 0) {
    const matched = dptStates.find((node) => normalizeGeoName(node.name) === norm);
    if (matched?.code) {
      const padded = padStateCode(matched.code);
      if (padded) return padded;
    }
  }

  return STATE_CODE_BY_NORM_NAME.get(norm) ?? null;
}

/** Devuelve el nombre oficial del estado para un código INE de 2 dígitos. */
export function getIneStateByCode(code: string): IneStateEntry | undefined {
  const padded = padStateCode(code);
  return padded ? STATE_BY_CODE.get(padded) : undefined;
}
