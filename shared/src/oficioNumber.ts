import { padStateCode, resolveIneStateCode } from './ineStates.js';
import type { DptNode, RuralidadEntryPayload } from './types.js';

const OFICIO_PARTS_REGEX = /^(\d{2})-(\d{7})$/;

export interface OficioRowLike {
  entryId?: string;
  numero_oficio?: string | null;
}

/**
 * Resuelve el código INE de 2 dígitos por defecto para el N° de Oficio de una solicitud.
 * Prioriza la Entidad Federal de residencia del solicitante (`entidad_federal`) y usa
 * el estado del primer período (`periodos[0].estado`) solo como respaldo.
 */
export function resolveDefaultOficioStateCode(
  entryPayload: Partial<RuralidadEntryPayload> | undefined | null,
  dptStates?: readonly DptNode[]
): string {
  const fromResidence = resolveIneStateCode(entryPayload?.entidad_federal, dptStates);
  if (fromResidence) return fromResidence;

  const firstPeriodState = entryPayload?.periodos?.[0]?.estado;
  const fromPeriod = resolveIneStateCode(firstPeriodState, dptStates);
  if (fromPeriod) return fromPeriod;

  return '01';
}

/** Extrae el conjunto único de números de oficio existentes en filas de la Tabla Abierta. */
export function extractExistingOficios(rows: readonly OficioRowLike[]): Set<string> {
  const unique = new Set<string>();
  for (const row of rows) {
    const raw = typeof row?.numero_oficio === 'string' ? row.numero_oficio.trim() : '';
    if (raw) {
      unique.add(raw);
    }
  }
  return unique;
}

/**
 * Calcula el siguiente número de oficio secuencial (`<CC>-<0000001>`)
 * de forma independiente por prefijo de estado `<CC>`.
 */
export function computeNextOficioNumber(
  stateCode: string,
  existingRows: readonly OficioRowLike[]
): string {
  const prefix = padStateCode(stateCode) ?? '01';
  let maxSeq = 0;

  for (const oficio of extractExistingOficios(existingRows)) {
    const match = OFICIO_PARTS_REGEX.exec(oficio);
    if (!match) continue;
    if (match[1] !== prefix) continue;
    const seq = Number.parseInt(match[2], 10);
    if (!Number.isNaN(seq) && seq > maxSeq) {
      maxSeq = seq;
    }
  }

  const nextSeq = String(maxSeq + 1).padStart(7, '0');
  return `${prefix}-${nextSeq}`;
}

/** Verifica si un número de oficio ya existe en las solicitudes aprobadas. */
export function isDuplicateOficio(
  candidate: string,
  existingRows: readonly OficioRowLike[]
): boolean {
  const clean = candidate.trim();
  if (!clean) return false;
  return extractExistingOficios(existingRows).has(clean);
}
