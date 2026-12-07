import type {
  FormEntryStatus,
  OficioRowLike,
  ResolutionStatus,
  RuralidadEntryPayload,
  RuralidadFormDefinition,
  RuralidadFormEntry,
  RuralidadResolutionPayload,
  SubmitEntryResponse,
} from '@ruralidad/shared';
import { apiClient } from './apiClient';

export interface ListEntriesResponse {
  entries: RuralidadFormEntry[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface OpenTableFlatRow {
  id?: string;
  entryId?: string;
  itemIndex?: number;
  nombres_apellidos?: string;
  cedula?: string;
  correo?: string;
  entidad_federal?: string;
  telefono?: string;
  direccion?: string;
  anio_inicio?: number;
  anio_culminacion?: number;
  estado?: string;
  municipio?: string;
  parroquia?: string;
  centro_poblado?: string;
  institucion_educativa?: string;
  es_rural?: boolean | null;
  poblacion?: number | null;
  censo?: string | null;
  status?: FormEntryStatus;
  numero_oficio?: string | null;
  observaciones?: string | null;
  createdAt?: string;
  resolvedAt?: string | null;
}

/**
 * Reagrupa las filas desglosadas por período de la Tabla Abierta (`/t/:shortCode`)
 * en solicitudes únicas indexadas por `entryId`, preservando conteo de períodos y metadatos.
 */
export function groupOpenTableRowsToEntries(
  rows: readonly OpenTableFlatRow[],
  monthFilter?: string
): RuralidadFormEntry[] {
  const byEntryId = new Map<
    string,
    { entry: RuralidadFormEntry; orderedPeriodos: Array<{ order: number; seq: number; item: RuralidadFormEntry['entryPayload']['periodos'][number] }> }
  >();

  rows.forEach((row, seq) => {
    const entryId = String(row.entryId || row.id || '').trim();
    if (!entryId) return;

    if (monthFilter && row.createdAt && !String(row.createdAt).startsWith(monthFilter)) {
      return;
    }

    const order =
      typeof row.itemIndex === 'number' && !Number.isNaN(row.itemIndex)
        ? row.itemIndex
        : Number.MAX_SAFE_INTEGER;
    const periodItem = {
      anio_inicio: Number(row.anio_inicio ?? 0),
      anio_culminacion: Number(row.anio_culminacion ?? 0),
      estado: String(row.estado ?? ''),
      municipio: String(row.municipio ?? ''),
      parroquia: String(row.parroquia ?? ''),
      centro_poblado: String(row.centro_poblado ?? ''),
      institucion_educativa: String(row.institucion_educativa ?? ''),
    };

    const existing = byEntryId.get(entryId);
    if (existing) {
      if (periodItem.estado) {
        existing.orderedPeriodos.push({ order, seq, item: periodItem });
      }
      return;
    }

    const status = (row.status || 'NEW') as FormEntryStatus;
    const orderedPeriodos = periodItem.estado ? [{ order, seq, item: periodItem }] : [];
    byEntryId.set(entryId, {
      orderedPeriodos,
      entry: {
        id: entryId,
        status,
        entryPayload: {
          nombres_apellidos: String(row.nombres_apellidos ?? ''),
          cedula: String(row.cedula ?? ''),
          correo: String(row.correo ?? ''),
          entidad_federal: String(row.entidad_federal ?? ''),
          telefono: String(row.telefono ?? ''),
          direccion: String(row.direccion ?? ''),
          periodos: [],
        },
        resolutionPayload:
          status === 'NEW'
            ? null
            : {
                numero_oficio: row.numero_oficio ?? null,
                observaciones: String(row.observaciones ?? ''),
                periodos: [],
              },
        createdAt: String(row.createdAt ?? ''),
        resolvedAt: row.resolvedAt ?? null,
      },
    });
  });

  return Array.from(byEntryId.values())
    .map(({ entry, orderedPeriodos }) => {
      orderedPeriodos.sort((a, b) => a.order - b.order || a.seq - b.seq);
      entry.entryPayload.periodos = orderedPeriodos.map((p) => p.item);
      return entry;
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export const ruralidadApi = {
  async getFormBySlug(slug: string): Promise<RuralidadFormDefinition> {
    return apiClient.request<RuralidadFormDefinition>(`/forms/${encodeURIComponent(slug)}`, {
      method: 'GET',
    });
  },

  async listEntries(
    formId: string,
    params: { status?: FormEntryStatus | 'ALL'; month?: string; page?: number; limit?: number }
  ): Promise<ListEntriesResponse> {
    const qs = new URLSearchParams();
    if (params.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params.month) qs.set('month', params.month);
    qs.set('page', String(params.page ?? 1));
    qs.set('limit', String(params.limit ?? 25));

    return apiClient.request<ListEntriesResponse>(
      `/forms/${encodeURIComponent(formId)}/entries?${qs.toString()}`,
      { method: 'GET' }
    );
  },

  /**
   * Búsqueda global por cédula, nombre u oficio en todo el historial usando
   * el filtrado dinámico del backend en la Tabla Abierta vinculada (`/t/:shortCode`).
   */
  async searchEntriesInOpenTable(
    linkedTableShortCode: string,
    params: { search: string; status?: FormEntryStatus | 'ALL'; month?: string }
  ): Promise<RuralidadFormEntry[]> {
    const qs = new URLSearchParams();
    qs.set('search', params.search.trim());
    if (params.status && params.status !== 'ALL') qs.set('status', params.status);
    qs.set('format', 'rows');
    qs.set('limit', '5000');

    const rows = await apiClient.request<OpenTableFlatRow[]>(
      `/t/${encodeURIComponent(linkedTableShortCode)}?${qs.toString()}`,
      { method: 'GET', skipAuth: true }
    );

    return groupOpenTableRowsToEntries(Array.isArray(rows) ? rows : [], params.month);
  },

  /** Consulta los números de oficio ya sellados (`VALID`) para calcular el siguiente correlativo. */
  async fetchValidOficios(linkedTableShortCode: string): Promise<OficioRowLike[]> {
    const qs = new URLSearchParams({
      status: 'VALID',
      select: 'entryId,numero_oficio',
      format: 'rows',
      limit: '5000',
    });
    const rows = await apiClient.request<OficioRowLike[]>(
      `/t/${encodeURIComponent(linkedTableShortCode)}?${qs.toString()}`,
      { method: 'GET', skipAuth: true }
    );
    return Array.isArray(rows) ? rows : [];
  },

  async getEntry(entryId: string): Promise<RuralidadFormEntry> {
    return apiClient.request<RuralidadFormEntry>(
      `/forms/entries/${encodeURIComponent(entryId)}`,
      { method: 'GET' }
    );
  },

  async submitPublicEntry(
    slug: string,
    payload: RuralidadEntryPayload
  ): Promise<SubmitEntryResponse> {
    return apiClient.request<SubmitEntryResponse>(
      `/public/forms/${encodeURIComponent(slug.trim())}/entries`,
      {
        method: 'POST',
        body: JSON.stringify(payload),
        skipAuth: true,
      }
    );
  },

  async resolveEntry(
    entryId: string,
    input: { status: ResolutionStatus; resolutionPayload: RuralidadResolutionPayload }
  ): Promise<RuralidadFormEntry> {
    return apiClient.request<RuralidadFormEntry>(
      `/forms/entries/${encodeURIComponent(entryId)}/resolve`,
      {
        method: 'PATCH',
        body: JSON.stringify(input),
      }
    );
  },

  async exportExcel(
    formId: string,
    params: { status?: FormEntryStatus | 'ALL'; month?: string }
  ): Promise<{ blob: Blob; filename: string }> {
    const qs = new URLSearchParams({ format: 'xlsx' });
    if (params.status && params.status !== 'ALL') qs.set('status', params.status);
    if (params.month) qs.set('month', params.month);

    return apiClient.download(
      `/forms/${encodeURIComponent(formId)}/export?${qs.toString()}`,
      `solicitudes-ruralidad.xlsx`
    );
  },

  async getSubscription(formId: string): Promise<{ subscribed: boolean }> {
    return apiClient.request<{ subscribed: boolean }>(
      `/forms/${encodeURIComponent(formId)}/subscription`,
      { method: 'GET' }
    );
  },

  async subscribe(formId: string): Promise<unknown> {
    return apiClient.request(`/forms/${encodeURIComponent(formId)}/subscribe`, {
      method: 'POST',
      body: JSON.stringify({ notifyOnNewEntry: true, notifyOnResolution: true }),
    });
  },

  async unsubscribe(formId: string): Promise<unknown> {
    return apiClient.request(`/forms/${encodeURIComponent(formId)}/subscribe`, {
      method: 'DELETE',
    });
  },
};
