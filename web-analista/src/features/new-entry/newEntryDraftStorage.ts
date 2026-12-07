import type { PeriodoDraft, PeriodoEntrada, PersonalDataDraft } from '@ruralidad/shared';

export const NEW_ENTRY_DRAFT_KEY = 'ruralidad_new_entry_draft_v1';

export interface NewEntryDraftSnapshot {
  v: 1;
  personal: PersonalDataDraft;
  periodoDraft: PeriodoDraft;
  periodos: PeriodoEntrada[];
}

export function hasAnyDraftContent(snapshot: Omit<NewEntryDraftSnapshot, 'v'>): boolean {
  const p = snapshot.personal;
  const hasPersonal = Boolean(
    p.nombres_apellidos.trim() ||
      p.cedulaNumber.trim() ||
      p.correo.trim() ||
      p.entidad_federal.trim() ||
      p.phoneNumber.trim() ||
      p.direccion.trim()
  );
  const d = snapshot.periodoDraft;
  const hasDraftPeriodo = Boolean(
    d.anio_inicio.trim() ||
      d.anio_culminacion.trim() ||
      d.estado.trim() ||
      d.municipio.trim() ||
      d.parroquia.trim() ||
      d.centro_poblado.trim() ||
      d.institucion_educativa.trim()
  );
  return hasPersonal || hasDraftPeriodo || snapshot.periodos.length > 0;
}

export function readNewEntryDraft(): NewEntryDraftSnapshot | null {
  try {
    if (typeof sessionStorage === 'undefined') return null;
    const raw = sessionStorage.getItem(NEW_ENTRY_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<NewEntryDraftSnapshot>;
    if (
      parsed?.v !== 1 ||
      !parsed.personal ||
      !parsed.periodoDraft ||
      !Array.isArray(parsed.periodos)
    ) {
      return null;
    }
    const snapshot: NewEntryDraftSnapshot = {
      v: 1,
      personal: parsed.personal,
      periodoDraft: parsed.periodoDraft,
      periodos: parsed.periodos,
    };
    return hasAnyDraftContent(snapshot) ? snapshot : null;
  } catch {
    return null;
  }
}

export function writeNewEntryDraft(snapshot: Omit<NewEntryDraftSnapshot, 'v'>): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    if (!hasAnyDraftContent(snapshot)) {
      sessionStorage.removeItem(NEW_ENTRY_DRAFT_KEY);
      return;
    }
    const payload: NewEntryDraftSnapshot = { v: 1, ...snapshot };
    sessionStorage.setItem(NEW_ENTRY_DRAFT_KEY, JSON.stringify(payload));
  } catch {
    // Entorno sin acceso a sessionStorage o cuota llena
  }
}

export function clearNewEntryDraft(): void {
  try {
    if (typeof sessionStorage === 'undefined') return;
    sessionStorage.removeItem(NEW_ENTRY_DRAFT_KEY);
  } catch {
    // Entorno sin acceso a sessionStorage
  }
}
