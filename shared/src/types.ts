/**
 * Contratos de dominio compartidos entre el plugin de WordPress,
 * la web de analista y el script de inicialización de monolith-backend.
 */

export type CedulaPrefix = 'V' | 'E';

export type PhoneOperator = '0412' | '0414' | '0416' | '0424' | '0426';

export type CensoYear = '2001' | '2011';

export type FormEntryStatus = 'NEW' | 'VALID' | 'INVALID';

export type ResolutionStatus = 'VALID' | 'INVALID';

/** Período laboral y ubicación geográfica enviado por el solicitante. */
export interface PeriodoEntrada {
  anio_inicio: number;
  anio_culminacion: number;
  estado: string;
  municipio: string;
  parroquia: string;
  centro_poblado: string;
  institucion_educativa: string;
}

/** Dictamen por período completado por el analista al aprobar. */
export interface PeriodoResolucion {
  es_rural: boolean;
  poblacion: number;
  censo: CensoYear;
}

/** Período combinado devuelto en `mergedPayload` tras la resolución. */
export type PeriodoCombinado = PeriodoEntrada & Partial<PeriodoResolucion>;

/** Payload público enviado por el plugin (POST /api/v1/public/forms/:slug/entries). */
export interface RuralidadEntryPayload {
  nombres_apellidos: string;
  cedula: string;
  correo: string;
  entidad_federal: string;
  telefono: string;
  direccion: string;
  periodos: PeriodoEntrada[];
}

/** Payload de resolución enviado por el analista (PATCH /api/v1/forms/entries/:id/resolve). */
export interface RuralidadResolutionPayload {
  numero_oficio: string | null;
  observaciones: string;
  periodos: PeriodoResolucion[];
}

/** Payload combinado devuelto por GET /api/v1/forms/entries/:id y PATCH /resolve. */
export interface RuralidadMergedPayload extends Omit<RuralidadEntryPayload, 'periodos'> {
  periodos: PeriodoCombinado[];
  numero_oficio?: string | null;
  observaciones?: string | null;
}

/** Respuesta de creación de entrada pública. */
export interface SubmitEntryResponse {
  id: string;
  status: FormEntryStatus;
  createdAt: string;
}

/** Metadatos resumidos de la tabla abierta vinculada a un formulario. */
export interface LinkedTableSummary {
  id: string;
  shortCode: string;
  tableName: string;
  rowCount?: number;
}

/** Definición de formulario devuelta por GET /api/v1/forms/:idOrSlug. */
export interface RuralidadFormDefinition {
  id: string;
  slug: string;
  title: string;
  folderId: string;
  linkedTableId?: string | null;
  linkedTable?: LinkedTableSummary | null;
  allowedResolutionStates: string[];
  createdAt: string;
}

/** Entrada individual o elemento de listado en la web de analista. */
export interface RuralidadFormEntry {
  id: string;
  formId?: string;
  status: FormEntryStatus;
  entryPayload: RuralidadEntryPayload;
  resolutionPayload?: RuralidadResolutionPayload | null;
  mergedPayload?: RuralidadMergedPayload;
  resolvedById?: string | null;
  resolvedBy?: {
    id: string;
    username: string;
    role?: string;
    profile?: Record<string, unknown> | null;
  } | null;
  resolvedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
}

/** Fila individual de la tabla geográfica DPT (/t/:shortCode?format=rows). */
export interface DptNode {
  id: string;
  name: string;
  code?: string;
  father?: string | null;
}

/** Error estructurado RFC 7807 devuelto por monolith-backend. */
export interface ProblemDetails {
  type?: string;
  title?: string;
  status?: number;
  detail?: string;
  message?: string;
  code?: string;
  instance?: string;
}

/**
 * Configuración viva del oficio PDF preparada para la Fase 2.
 * Nunca se persiste por solicitud en BD: al emitir o reimprimir siempre
 * toma el firmante, analista y fecha (YYYYMMDD) vigentes.
 */
export interface OfficePdfMetadata {
  firmanteNombre: string;
  firmanteCargo: string;
  inicialesGerente: string;
  inicialesAnalista: string;
  piePagina: string;
}
