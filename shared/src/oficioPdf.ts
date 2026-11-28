import { getIneStateByCode, INE_STATES, padStateCode } from './ineStates.js';
import type { PeriodoCombinado } from './types.js';

/** Tipos de oficio oficial emitidos para solicitudes aprobadas (`VALID`). */
export type OficioDocumentType = 'RURAL' | 'NO_RURAL';

/** Clasificación de períodos de una solicitud aprobada para emitir Oficio Rural y/o No Rural. */
export interface EntryOficiosClassification {
  ruralPeriodos: PeriodoCombinado[];
  noRuralPeriodos: PeriodoCombinado[];
  hasRural: boolean;
  hasNoRural: boolean;
  isMixed: boolean;
  defaultType: OficioDocumentType;
}

/** Nombre canónico del archivo/tabla JSON en la carpeta `solicitudes` de monolith-backend. */
export const DEFAULT_OFICIO_CONFIG_TABLE_NAME = 'gerencias-oficio.json';

/** ShortCode por defecto de la tabla `gerencias-oficio.json` en monolith-backend (`/t/Pr2Yy8k946`). */
export const DEFAULT_OFICIO_CONFIG_SHORT_CODE = 'Pr2Yy8k946';

/** ShortCode por defecto del logo institucional INE en monolith-backend (`/i/EvhfbFeTqd` — `logo-ine.jpg`). */
export const DEFAULT_INE_LOGO_SHORT_CODE = 'EvhfbFeTqd';

/** ShortCode por defecto de la marca de agua institucional INE en monolith-backend (`/i/CvLpgTgBVE` — `INE.png`). */
export const DEFAULT_INE_WATERMARK_SHORT_CODE = 'CvLpgTgBVE';

/** Código INE de la Sede Central (Distrito Capital / Caracas), usado además como respaldo oficial. */
export const DEFAULT_SEDE_CENTRAL_CODE = '01';

/** Pie de página oficial de la Sede Central (3 líneas idénticas a `pdf-v2`). */
export const DEFAULT_OFICIO_FOOTER = [
  'Av. José Félix Sosa, entre Av. Sur Altamira y Av. del Ávila, Torre Británica, Mezzanina 2,',
  'Oficina Servicio de Atención al Usuario. Altamira, Caracas - Distrito Capital.',
  '(0212)201-02-74 / 02-75 / 02-16',
].join('\n');

/** Nota censal histórica oficial idéntica a `pdf-v2`. */
export const DEFAULT_OFICIO_NOTA_CENSAL =
  'Nota: Hasta el XI Censo de Población y Vivienda (1981) se entiende como Población Rural la población residente en centros poblados de menos de 1.000 habitantes, desde el XII Censo de Población y Vivienda (1990), hasta el XIII Censo de Población y Vivienda (2001) la de menos de 2.500 habitantes.';

/** Línea de fuente institucional idéntica a `pdf-v2`. */
export const DEFAULT_OFICIO_FUENTE =
  'Fuente: Nomenclador de centros poblados y comunidades indígenas, INE.';

/** Fila individual de la tabla `gerencias-oficio.json` en `monolith-backend`. */
export interface GerenciaOficioRecord {
  codigo_entidad: string;
  entidad: string;
  ciudad: string;
  firmante_nombre: string;
  firmante_iniciales: string;
  firmante_cargo: string;
  pie_pagina: string;
}

/** Configuración efectiva resuelta para emitir un Oficio PDF (incluyendo trazabilidad de respaldo `01`). */
export interface ResolvedGerenciaOficio {
  requestedCode: string;
  requestedEntidad: string;
  effectiveCode: string;
  effectiveEntidad: string;
  usedFallbackToCentral: boolean;
  ciudad: string;
  firmanteNombre: string;
  firmanteIniciales: string;
  firmanteCargo: string;
  piePagina: string;
}

/** Capitales por defecto de las 25 entidades INE para la semilla inicial de `gerencias-oficio.json`. */
export const INE_STATE_CAPITALS: Record<string, string> = {
  '01': 'Caracas',
  '02': 'Puerto Ayacucho',
  '03': 'Barcelona',
  '04': 'San Fernando de Apure',
  '05': 'Maracay',
  '06': 'Barinas',
  '07': 'Ciudad Bolívar',
  '08': 'Valencia',
  '09': 'San Carlos',
  '10': 'Tucupita',
  '11': 'Santa Ana de Coro',
  '12': 'San Juan de los Morros',
  '13': 'Barquisimeto',
  '14': 'Mérida',
  '15': 'Los Teques',
  '16': 'Maturín',
  '17': 'La Asunción',
  '18': 'Guanare',
  '19': 'Cumaná',
  '20': 'San Cristóbal',
  '21': 'Trujillo',
  '22': 'San Felipe',
  '23': 'Maracaibo',
  '24': 'La Guaira',
  '25': 'Caracas',
};

/** Registro por defecto de Sede Central (`01` Distrito Capital — Caracas, Arold Santana). */
export const DEFAULT_SEDE_CENTRAL_RECORD: GerenciaOficioRecord = {
  codigo_entidad: '01',
  entidad: 'Distrito Capital',
  ciudad: 'Caracas',
  firmante_nombre: 'Arold Santana',
  firmante_iniciales: 'AS',
  firmante_cargo: 'Gerente de Servicios de Atención al Usuario',
  pie_pagina: DEFAULT_OFICIO_FOOTER,
};

/** Genera la semilla canónica completa de las 25 entidades INE (`01`..`25`). */
export function createDefaultGerenciasCatalog(): GerenciaOficioRecord[] {
  return INE_STATES.map((st) => {
    if (st.code === DEFAULT_SEDE_CENTRAL_CODE) {
      return { ...DEFAULT_SEDE_CENTRAL_RECORD };
    }
    return {
      codigo_entidad: st.code,
      entidad: st.name,
      ciudad: INE_STATE_CAPITALS[st.code] || st.name,
      firmante_nombre: '',
      firmante_iniciales: '',
      firmante_cargo: '',
      pie_pagina: '',
    };
  });
}

function cleanCellString(val: unknown): string {
  if (val === null || val === undefined) return '';
  return String(val).replace(/\r\n/g, '\n').trim();
}

/**
 * Fusiona las filas crudas leídas desde `monolith-backend` con las 25 entidades canónicas,
 * garantizando siempre orden `01`..`25` y respaldo válido en Sede Central (`01`).
 */
export function mergeGerenciasCatalog(
  rawRows?: readonly Record<string, unknown>[] | null
): GerenciaOficioRecord[] {
  const defaults = createDefaultGerenciasCatalog();
  if (!Array.isArray(rawRows) || rawRows.length === 0) {
    return defaults;
  }

  const byCode = new Map<string, Record<string, unknown>>();
  for (const row of rawRows) {
    if (!row || typeof row !== 'object') continue;
    const rawCode = row.codigo_entidad ?? row.code ?? row.codigo;
    if (rawCode === null || rawCode === undefined) continue;
    const padded = padStateCode(String(rawCode));
    if (padded) {
      byCode.set(padded, row);
    }
  }

  return defaults.map((base) => {
    const incoming = byCode.get(base.codigo_entidad);
    if (!incoming) return base;

    const ciudad = cleanCellString(incoming.ciudad) || base.ciudad;
    const firmante_nombre = cleanCellString(incoming.firmante_nombre);
    const firmante_iniciales = cleanCellString(incoming.firmante_iniciales).toUpperCase();
    const firmante_cargo = cleanCellString(incoming.firmante_cargo);
    const pie_pagina = cleanCellString(incoming.pie_pagina);

    if (base.codigo_entidad === DEFAULT_SEDE_CENTRAL_CODE) {
      return {
        codigo_entidad: base.codigo_entidad,
        entidad: base.entidad,
        ciudad: ciudad || DEFAULT_SEDE_CENTRAL_RECORD.ciudad,
        firmante_nombre: firmante_nombre || DEFAULT_SEDE_CENTRAL_RECORD.firmante_nombre,
        firmante_iniciales:
          firmante_iniciales ||
          deriveSignerInitials(firmante_nombre || DEFAULT_SEDE_CENTRAL_RECORD.firmante_nombre),
        firmante_cargo: firmante_cargo || DEFAULT_SEDE_CENTRAL_RECORD.firmante_cargo,
        pie_pagina: pie_pagina || DEFAULT_SEDE_CENTRAL_RECORD.pie_pagina,
      };
    }

    return {
      codigo_entidad: base.codigo_entidad,
      entidad: base.entidad,
      ciudad,
      firmante_nombre,
      firmante_iniciales,
      firmante_cargo,
      pie_pagina,
    };
  });
}

function stripDiacritics(input: string): string {
  return input.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Extrae el código INE de 2 dígitos desde `numero_oficio` (`15-0000001` -> `'15'`), respaldo `'01'`. */
export function extractStateCodeFromOficio(numeroOficio: string | null | undefined): string {
  if (!numeroOficio) return DEFAULT_SEDE_CENTRAL_CODE;
  const trimmed = numeroOficio.trim();
  const match = /^(\d{2})(?:-|$)/.exec(trimmed);
  if (!match) return DEFAULT_SEDE_CENTRAL_CODE;
  const code = padStateCode(match[1]);
  return code && getIneStateByCode(code) ? code : DEFAULT_SEDE_CENTRAL_CODE;
}

/** Deriva 2 iniciales MAYÚSCULAS a partir del nombre del firmante (`"Arold Santana"` -> `"AS"`). */
export function deriveSignerInitials(fullName: string): string {
  const words = stripDiacritics(fullName)
    .replace(/[^a-zA-Z\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  if (words.length === 1 && words[0].length >= 2) {
    return words[0].slice(0, 2).toUpperCase();
  }
  if (words.length === 1 && words[0].length === 1) {
    return words[0].toUpperCase();
  }
  return DEFAULT_SEDE_CENTRAL_RECORD.firmante_iniciales;
}

/** Normaliza iniciales de analista: solo letras `a-z` en minúsculas (máximo 4 caracteres). */
export function normalizeAnalystInitials(raw: string): string {
  return stripDiacritics(raw)
    .replace(/[^a-zA-Z]/g, '')
    .toLowerCase()
    .slice(0, 4);
}

/** Sugiere 2 iniciales en minúsculas a partir del `username` del colaborador autenticado. */
export function deriveAnalystInitials(username: string | null | undefined): string {
  if (!username) return 'an';
  const cleaned = stripDiacritics(username).trim();
  const parts = cleaned
    .split(/[\s._-]+/)
    .map((p) => p.replace(/[^a-zA-Z]/g, ''))
    .filter(Boolean);

  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toLowerCase();
  }
  const letters = cleaned.replace(/[^a-zA-Z]/g, '').toLowerCase();
  if (letters.length >= 2) return letters.slice(0, 2);
  if (letters.length === 1) return letters;
  return 'an';
}

/**
 * Resuelve los datos vigentes del firmante, cargo, ciudad y pie de página a partir de un
 * `numero_oficio` (`15-0000001`) o código de entidad (`15`), aplicando respaldo automático
 * a Sede Central (`01` Distrito Capital / Caracas) si esa entidad aún no tiene firmante configurado.
 */
export function resolveGerenciaForOficio(
  codigoEntidadOrOficio: string | null | undefined,
  catalog?: readonly GerenciaOficioRecord[] | null
): ResolvedGerenciaOficio {
  const safeCatalog = catalog && catalog.length > 0 ? catalog : createDefaultGerenciasCatalog();
  const requestedCode = extractStateCodeFromOficio(codigoEntidadOrOficio);
  const requestedState = getIneStateByCode(requestedCode);
  const requestedEntidad = requestedState?.name ?? 'Distrito Capital';

  const central =
    safeCatalog.find((r) => r.codigo_entidad === DEFAULT_SEDE_CENTRAL_CODE) ??
    DEFAULT_SEDE_CENTRAL_RECORD;

  const centralNombre = central.firmante_nombre.trim() || DEFAULT_SEDE_CENTRAL_RECORD.firmante_nombre;
  const centralIniciales =
    central.firmante_iniciales.trim().toUpperCase() || deriveSignerInitials(centralNombre);
  const centralCargo = central.firmante_cargo.trim() || DEFAULT_SEDE_CENTRAL_RECORD.firmante_cargo;
  const centralCiudad = central.ciudad.trim() || DEFAULT_SEDE_CENTRAL_RECORD.ciudad;
  const centralPie = central.pie_pagina.trim() || DEFAULT_SEDE_CENTRAL_RECORD.pie_pagina;

  const target = safeCatalog.find((r) => r.codigo_entidad === requestedCode);
  const hasOwnSigner = Boolean(target?.firmante_nombre?.trim());

  if (!target || !hasOwnSigner) {
    return {
      requestedCode,
      requestedEntidad,
      effectiveCode: DEFAULT_SEDE_CENTRAL_CODE,
      effectiveEntidad: central.entidad || DEFAULT_SEDE_CENTRAL_RECORD.entidad,
      usedFallbackToCentral: requestedCode !== DEFAULT_SEDE_CENTRAL_CODE,
      ciudad: centralCiudad,
      firmanteNombre: centralNombre,
      firmanteIniciales: centralIniciales,
      firmanteCargo: centralCargo,
      piePagina: centralPie,
    };
  }

  const ownNombre = target.firmante_nombre.trim();
  const ownIniciales =
    target.firmante_iniciales.trim().toUpperCase() || deriveSignerInitials(ownNombre);

  return {
    requestedCode,
    requestedEntidad,
    effectiveCode: target.codigo_entidad,
    effectiveEntidad: target.entidad || requestedEntidad,
    usedFallbackToCentral: false,
    ciudad: target.ciudad.trim() || centralCiudad,
    firmanteNombre: ownNombre,
    firmanteIniciales: ownIniciales,
    firmanteCargo: target.firmante_cargo.trim() || centralCargo,
    piePagina: target.pie_pagina.trim() || centralPie,
  };
}

const SPANISH_MONTHS = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

/** Formatea una fecha (`Date`, `YYYY-MM-DD` o ISO) en formato largo español: `28 de noviembre de 2026`. */
export function formatSpanishLongDate(dateOrIso: Date | string): string {
  if (!dateOrIso) return '';
  if (typeof dateOrIso === 'string') {
    const trimmed = dateOrIso.trim();
    const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
    if (ymd) {
      const year = Number.parseInt(ymd[1], 10);
      const monthIdx = Number.parseInt(ymd[2], 10) - 1;
      const day = Number.parseInt(ymd[3], 10);
      if (monthIdx >= 0 && monthIdx < 12) {
        return `${day} de ${SPANISH_MONTHS[monthIdx]} de ${year}`;
      }
    }
    const parsed = new Date(trimmed);
    if (Number.isNaN(parsed.getTime())) return trimmed;
    return `${parsed.getDate()} de ${SPANISH_MONTHS[parsed.getMonth()]} de ${parsed.getFullYear()}`;
  }

  if (Number.isNaN(dateOrIso.getTime())) return '';
  return `${dateOrIso.getDate()} de ${SPANISH_MONTHS[dateOrIso.getMonth()]} de ${dateOrIso.getFullYear()}`;
}

/** Formatea una fecha local como `YYYYMMDD` (usado al final del Código de Archivo `AS/sg 20261128`). */
export function formatCompactYyyymmdd(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}${month}${day}`;
}

/** Construye el Código de Archivo oficial: `XX/yy YYYYMMDD` (ej. `AS/sg 20261128`). */
export function buildArchivoReferenceCode(
  firmanteIniciales: string,
  analistaIniciales: string,
  date: Date = new Date()
): string {
  const signer =
    stripDiacritics(firmanteIniciales)
      .replace(/[^a-zA-Z]/g, '')
      .toUpperCase()
      .slice(0, 4) || DEFAULT_SEDE_CENTRAL_RECORD.firmante_iniciales;
  const analyst = normalizeAnalystInitials(analistaIniciales) || 'an';
  return `${signer}/${analyst} ${formatCompactYyyymmdd(date)}`;
}

/**
 * Formatea una cédula venezolana con puntos de miles manteniendo su prefijo (`V-24087712` -> `V-24.087.712`),
 * replicando el formato oficial de `pdf-v2`.
 */
export function formatCedulaWithDots(rawCedula: string): string {
  const trimmed = (rawCedula || '').trim();
  if (!trimmed) return '';
  const prefixMatch = /^([VEJvej])\s*-?\s*(.+)$/.exec(trimmed);
  const prefix = prefixMatch ? `${prefixMatch[1].toUpperCase()}-` : '';
  const body = prefixMatch ? prefixMatch[2] : trimmed;
  const digits = body.replace(/\D/g, '');
  if (!digits) return trimmed;
  const formatted = digits.replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return `${prefix}${formatted}`;
}

/**
 * Clasifica los períodos de una solicitud en Rural (`es_rural === true`) y No Rural (`es_rural === false`)
 * en una sola pasada. Si ningún período trae `es_rural` booleano (datos heredados), se tratan como Rural.
 */
export function classifyEntryOficios(
  periodos?: readonly PeriodoCombinado[] | null
): EntryOficiosClassification {
  const list = Array.isArray(periodos) ? periodos : [];
  const ruralPeriodos: PeriodoCombinado[] = [];
  const noRuralPeriodos: PeriodoCombinado[] = [];
  let hasExplicitClassification = false;

  for (const item of list) {
    if (item.es_rural === true) {
      hasExplicitClassification = true;
      ruralPeriodos.push(item);
    } else if (item.es_rural === false) {
      hasExplicitClassification = true;
      noRuralPeriodos.push(item);
    }
  }

  if (!hasExplicitClassification && list.length > 0) {
    ruralPeriodos.push(...list);
  }

  const hasRural = ruralPeriodos.length > 0;
  const hasNoRural = noRuralPeriodos.length > 0;
  const isMixed = hasRural && hasNoRural;
  const defaultType: OficioDocumentType = hasRural || !hasNoRural ? 'RURAL' : 'NO_RURAL';

  return {
    ruralPeriodos,
    noRuralPeriodos,
    hasRural,
    hasNoRural,
    isMixed,
    defaultType,
  };
}

/** Devuelve los períodos correspondientes a una plantilla específica (`RURAL` o `NO_RURAL`). */
export function getPeriodosForOficioType(
  periodos: readonly PeriodoCombinado[] | null | undefined,
  docType: OficioDocumentType
): PeriodoCombinado[] {
  const classified = classifyEntryOficios(periodos);
  return docType === 'NO_RURAL' ? classified.noRuralPeriodos : classified.ruralPeriodos;
}

/** Genera el nombre oficial del archivo PDF descargado según tipo de oficio (`RURAL` o `NO_RURAL`). */
export function buildOficioPdfFilename(
  numeroOficio: string,
  cedula: string,
  docType: OficioDocumentType = 'RURAL'
): string {
  const safeOficio = (numeroOficio || '').replace(/[^a-zA-Z0-9-]/g, '').trim() || 'Oficio';
  const digits = (cedula || '').replace(/\D/g, '').trim() || 'SN';
  const prefix = docType === 'NO_RURAL' ? 'Oficio_NoRural' : 'Oficio';
  return `${prefix}_${safeOficio}_CI${digits}.pdf`;
}
