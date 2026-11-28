import { getIneStateByCode } from './ineStates.js';
import type {
  CedulaPrefix,
  CensoYear,
  PeriodoEntrada,
  PeriodoResolucion,
  PhoneOperator,
  RuralidadEntryPayload,
} from './types.js';

export const CEDULA_PREFIXES: readonly CedulaPrefix[] = ['V', 'E'] as const;
export const PHONE_OPERATORS: readonly PhoneOperator[] = ['0412', '0414', '0416', '0424', '0426'] as const;
export const CENSO_YEARS: readonly CensoYear[] = ['2001', '2011'] as const;

const CEDULA_REGEX = /^(V|E)-\d{6,9}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_REGEX = /^(0412|0414|0416|0424|0426)-\d{7}$/;
const OFICIO_REGEX = /^\d{2}-\d{7}$/;

export interface PersonalDataDraft {
  nombres_apellidos: string;
  cedulaPrefix: CedulaPrefix;
  cedulaNumber: string;
  correo: string;
  entidad_federal: string;
  phoneOperator: PhoneOperator;
  phoneNumber: string;
  direccion: string;
}

export interface PeriodoDraft {
  anio_inicio: string;
  anio_culminacion: string;
  estado: string;
  municipio: string;
  parroquia: string;
  centro_poblado: string;
  institucion_educativa: string;
}

export interface PeriodoResolucionDraft {
  es_rural: boolean | null;
  poblacion: string;
  censo: CensoYear;
}

export type FieldErrorMap<T extends string = string> = Partial<Record<T, string>>;

/** Limpia solo dígitos de un texto. */
export function digitsOnly(value: string): string {
  return value.replace(/\D/g, '');
}

/** Compone la cédula canónica ("V-12345678"). */
export function formatCedula(prefix: CedulaPrefix, numberRaw: string): string {
  return `${prefix}-${digitsOnly(numberRaw)}`;
}

/** Compone el teléfono celular canónico ("0412-1234567"). */
export function formatPhone(operator: PhoneOperator, numberRaw: string): string {
  return `${operator}-${digitsOnly(numberRaw)}`;
}

export function isValidCedula(value: string): boolean {
  return CEDULA_REGEX.test(value.trim());
}

export function isValidEmail(value: string): boolean {
  return EMAIL_REGEX.test(value.trim());
}

export function isValidPhone(value: string): boolean {
  return PHONE_REGEX.test(value.trim());
}

export function isValidOficioNumber(value: string): boolean {
  const match = OFICIO_REGEX.exec(value.trim());
  if (!match) return false;
  const [stateCode, seqStr] = value.trim().split('-');
  if (!getIneStateByCode(stateCode)) return false;
  return Number.parseInt(seqStr, 10) >= 1;
}

/** Valida los 6 campos obligatorios del Paso 1 (Datos Personales). */
export function validatePersonalData(draft: PersonalDataDraft): FieldErrorMap<keyof PersonalDataDraft> {
  const errors: FieldErrorMap<keyof PersonalDataDraft> = {};

  if (draft.nombres_apellidos.trim().length < 3) {
    errors.nombres_apellidos = 'Ingrese sus nombres y apellidos completos.';
  }

  const cedulaFormatted = formatCedula(draft.cedulaPrefix, draft.cedulaNumber);
  if (!isValidCedula(cedulaFormatted)) {
    errors.cedulaNumber = 'Ingrese una cédula válida de 6 a 9 dígitos.';
  }

  if (!isValidEmail(draft.correo)) {
    errors.correo = 'Ingrese un correo electrónico válido.';
  }

  if (!draft.entidad_federal.trim()) {
    errors.entidad_federal = 'Seleccione su entidad federal de residencia.';
  }

  const phoneFormatted = formatPhone(draft.phoneOperator, draft.phoneNumber);
  if (!isValidPhone(phoneFormatted)) {
    errors.phoneNumber = 'Ingrese los 7 dígitos de su teléfono celular.';
  }

  if (draft.direccion.trim().length < 5) {
    errors.direccion = 'Indique una dirección de habitación más detallada.';
  }

  return errors;
}

/** Valida un período laboral antes de añadirlo a la tabla del Paso 2. */
export function validatePeriodoDraft(
  draft: PeriodoDraft,
  currentYear: number = new Date().getFullYear()
): { errors: FieldErrorMap<keyof PeriodoDraft>; value?: PeriodoEntrada } {
  const errors: FieldErrorMap<keyof PeriodoDraft> = {};

  const inicio = Number.parseInt(draft.anio_inicio.trim(), 10);
  const culminacion = Number.parseInt(draft.anio_culminacion.trim(), 10);

  if (!/^\d{4}$/.test(draft.anio_inicio.trim()) || inicio < 1950 || inicio > currentYear) {
    errors.anio_inicio = `Ingrese un año de inicio válido entre 1950 y ${currentYear}.`;
  }

  if (!/^\d{4}$/.test(draft.anio_culminacion.trim()) || culminacion < 1950 || culminacion > currentYear + 1) {
    errors.anio_culminacion = `Ingrese un año de culminación válido entre 1950 y ${currentYear + 1}.`;
  } else if (!errors.anio_inicio && culminacion < inicio) {
    errors.anio_culminacion = 'El año de culminación no puede ser menor al año de inicio.';
  }

  if (!draft.estado.trim()) {
    errors.estado = 'Seleccione el estado.';
  }
  if (!draft.municipio.trim()) {
    errors.municipio = 'Seleccione el municipio.';
  }
  if (!draft.parroquia.trim()) {
    errors.parroquia = 'Seleccione la parroquia.';
  }
  if (draft.centro_poblado.trim().length < 2) {
    errors.centro_poblado = 'Ingrese el centro poblado, sector o caserío.';
  }
  if (draft.institucion_educativa.trim().length < 3) {
    errors.institucion_educativa = 'Ingrese la institución educativa donde trabaja.';
  }

  if (Object.keys(errors).length > 0) {
    return { errors };
  }

  return {
    errors,
    value: {
      anio_inicio: inicio,
      anio_culminacion: culminacion,
      estado: draft.estado.trim(),
      municipio: draft.municipio.trim(),
      parroquia: draft.parroquia.trim(),
      centro_poblado: draft.centro_poblado.trim(),
      institucion_educativa: draft.institucion_educativa.trim(),
    },
  };
}

/** Indica si el usuario escribió parcialmente algún campo del subformulario sin añadirlo aún. */
export function hasPartialPeriodoDraft(draft: PeriodoDraft): boolean {
  return Boolean(
    draft.anio_inicio.trim() ||
      draft.anio_culminacion.trim() ||
      draft.estado.trim() ||
      draft.municipio.trim() ||
      draft.parroquia.trim() ||
      draft.centro_poblado.trim() ||
      draft.institucion_educativa.trim()
  );
}

/** Construye el payload final del plugin validando Paso 1 + al menos 1 período. */
export function buildEntryPayload(
  personal: PersonalDataDraft,
  periodos: PeriodoEntrada[]
): RuralidadEntryPayload {
  return {
    nombres_apellidos: personal.nombres_apellidos.trim(),
    cedula: formatCedula(personal.cedulaPrefix, personal.cedulaNumber),
    correo: personal.correo.trim(),
    entidad_federal: personal.entidad_federal.trim(),
    telefono: formatPhone(personal.phoneOperator, personal.phoneNumber),
    direccion: personal.direccion.trim(),
    periodos,
  };
}

/** Valida los dictámenes por período del analista antes de aprobar (VALID). */
export function validatePeriodosResolution(
  drafts: PeriodoResolucionDraft[]
): { valid: boolean; rowErrors: Array<FieldErrorMap<'es_rural' | 'poblacion' | 'censo'>>; values: PeriodoResolucion[] } {
  const rowErrors: Array<FieldErrorMap<'es_rural' | 'poblacion' | 'censo'>> = [];
  const values: PeriodoResolucion[] = [];
  let valid = drafts.length > 0;

  for (const row of drafts) {
    const err: FieldErrorMap<'es_rural' | 'poblacion' | 'censo'> = {};

    if (row.es_rural === null || row.es_rural === undefined) {
      err.es_rural = 'Seleccione Sí o No.';
    }

    const rawPop = row.poblacion.trim();
    const popNum = Number(rawPop);
    if (rawPop === '' || !Number.isInteger(popNum) || popNum < 0) {
      err.poblacion = 'Ingrese un entero mayor o igual a 0.';
    }

    if (row.censo !== '2001' && row.censo !== '2011') {
      err.censo = 'Seleccione 2001 o 2011.';
    }

    if (Object.keys(err).length > 0) {
      valid = false;
    } else {
      values.push({
        es_rural: Boolean(row.es_rural),
        poblacion: popNum,
        censo: row.censo,
      });
    }

    rowErrors.push(err);
  }

  return { valid, rowErrors, values };
}

/** Valida el motivo obligatorio de rechazo al descartar (INVALID). */
export function validateRejectionReason(observaciones: string): string | null {
  if (observaciones.trim().length < 5) {
    return 'Indique el motivo del descarte en Observaciones (mínimo 5 caracteres).';
  }
  return null;
}
