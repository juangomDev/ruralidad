import {
  createDefaultGerenciasCatalog,
  mergeGerenciasCatalog,
  type GerenciaOficioRecord,
} from '@ruralidad/shared';
import { appEnv } from '../config/env';
import { apiClient } from './apiClient';

interface TableListItem {
  id: string;
  shortCode: string;
  tableName: string;
  folderId?: string | null;
}

interface ListTablesResponse {
  tables?: TableListItem[];
}

export interface GerenciasCatalogState {
  tableId: string | null;
  shortCode: string | null;
  tableName: string;
  isPersisted: boolean;
  records: GerenciaOficioRecord[];
}

function normalizeName(name: string): string {
  return name.trim().toLowerCase();
}

/**
 * Servicio HTTP para leer y mantener la tabla JSON `gerencias-oficio.json` en `monolith-backend`
 * dentro de la misma carpeta `solicitudes` (`POST /api/v1/tables` inicial y `PUT /api/v1/tables/:id` Hot-Swap).
 */
export const gerenciasService = {
  async findConfigTable(folderId: string): Promise<TableListItem | null> {
    const targetName = appEnv.oficioConfigTableName;
    const targetShortCode = appEnv.oficioConfigShortCode.trim();
    const baseSearch = targetName.replace(/\.json$/i, '');
    const qs = new URLSearchParams({
      folderId,
      search: baseSearch,
      limit: '20',
    });

    const res = await apiClient.request<ListTablesResponse>(`/api/v1/tables?${qs.toString()}`, {
      method: 'GET',
    });
    const list = Array.isArray(res?.tables) ? res.tables : [];
    if (targetShortCode) {
      const byCode = list.find((t) => t.shortCode === targetShortCode);
      if (byCode) return byCode;
    }
    const exact = list.find((t) => normalizeName(t.tableName) === normalizeName(targetName));
    if (exact) return exact;

    // Respaldo global por shortCode: evita duplicar la tabla si fue subida en otra carpeta distinta a `solicitudes`
    if (targetShortCode) {
      const globalRes = await apiClient
        .request<ListTablesResponse>('/api/v1/tables?limit=100', { method: 'GET' })
        .catch(() => null);
      const globalList = Array.isArray(globalRes?.tables) ? globalRes.tables : [];
      return globalList.find((t) => t.shortCode === targetShortCode) ?? null;
    }

    return null;
  },

  async loadCatalog(folderId: string): Promise<GerenciasCatalogState> {
    const tableName = appEnv.oficioConfigTableName;
    let matched: TableListItem | null = null;

    try {
      matched = await this.findConfigTable(folderId);
    } catch {
      matched = null;
    }

    const shortCode = matched?.shortCode || appEnv.oficioConfigShortCode || null;
    if (!shortCode) {
      return {
        tableId: null,
        shortCode: null,
        tableName,
        isPersisted: false,
        records: createDefaultGerenciasCatalog(),
      };
    }

    try {
      const rows = await apiClient.request<Record<string, unknown>[]>(
        `/t/${encodeURIComponent(shortCode)}?format=rows&limit=100&_ts=${Date.now()}`,
        {
          method: 'GET',
          skipAuth: true,
          cache: 'no-store',
        }
      );
      return {
        tableId: matched?.id ?? null,
        shortCode,
        tableName: matched?.tableName || tableName,
        isPersisted: true,
        records: mergeGerenciasCatalog(Array.isArray(rows) ? rows : []),
      };
    } catch {
      return {
        tableId: matched?.id ?? null,
        shortCode,
        tableName: matched?.tableName || tableName,
        isPersisted: Boolean(matched),
        records: createDefaultGerenciasCatalog(),
      };
    }
  },

  async saveCatalog(params: {
    folderId: string;
    tableId: string | null;
    records: readonly GerenciaOficioRecord[];
  }): Promise<GerenciasCatalogState> {
    const normalizedRecords = mergeGerenciasCatalog(
      params.records as unknown as Record<string, unknown>[]
    );
    const tableName = appEnv.oficioConfigTableName;
    const jsonContent = JSON.stringify(normalizedRecords, null, 2);
    const file = new File([jsonContent], tableName, { type: 'application/json' });

    // Si aún no tenemos tableId local, verificamos una vez en servidor para no duplicar
    let resolvedTableId = params.tableId;
    if (!resolvedTableId) {
      const existing = await this.findConfigTable(params.folderId).catch(() => null);
      resolvedTableId = existing?.id ?? null;
    }

    const formData = new FormData();
    if (!resolvedTableId) {
      formData.append('folderId', params.folderId);
    }
    formData.append('file', file);

    const endpoint = resolvedTableId
      ? `/api/v1/tables/${encodeURIComponent(resolvedTableId)}`
      : '/api/v1/tables';
    const method = resolvedTableId ? 'PUT' : 'POST';

    const rawRes = await apiClient.request<
      TableListItem & { table?: TableListItem }
    >(endpoint, {
      method,
      body: formData,
    });
    const saved = rawRes?.table ?? rawRes;

    return {
      tableId: saved?.id || resolvedTableId,
      shortCode: saved?.shortCode || null,
      tableName: saved?.tableName || tableName,
      isPersisted: true,
      records: normalizedRecords,
    };
  },
};
