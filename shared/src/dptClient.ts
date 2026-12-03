import type { DptNode } from './types.js';

export interface DptClientConfig {
  apiBaseUrl: string;
  shortCode: string;
  rootId?: string;
  fetcher?: typeof fetch;
}

/** Normaliza una URL base eliminando únicamente barras finales (NUNCA recorta /api/v1). */
export function normalizeApiBaseUrl(baseUrl: string): string {
  return baseUrl.trim().replace(/\/+$/, '');
}

/**
 * Cliente ligero y con caché en memoria para la tabla jerárquica DPT
 * servida por monolith-backend (`GET /t/:shortCode?father=...&format=rows&limit=250`).
 */
export class DptClient {
  private readonly cache = new Map<string, DptNode[]>();
  private readonly inFlight = new Map<string, Promise<DptNode[]>>();
  private readonly baseUrl: string;
  private readonly shortCode: string;
  private readonly rootId: string;
  private readonly fetcher: typeof fetch;

  constructor(config: DptClientConfig) {
    this.baseUrl = normalizeApiBaseUrl(config.apiBaseUrl);
    this.shortCode = config.shortCode.trim();
    this.rootId = (config.rootId ?? '').trim();
    this.fetcher = config.fetcher ?? ((input, init) => fetch(input, init));
  }

  /** Carga la lista de Estados (nivel raíz de la tabla DPT). */
  async getStates(signal?: AbortSignal): Promise<DptNode[]> {
    return this.getChildren(this.rootId || 'null', signal);
  }

  /** Carga los hijos directos de un nodo DPT (Municipios de un Estado o Parroquias de un Municipio). */
  async getChildren(fatherId: string, _signal?: AbortSignal): Promise<DptNode[]> {
    const key = fatherId.trim() || 'null';
    const cached = this.cache.get(key);
    if (cached) return cached;

    const existingPromise = this.inFlight.get(key);
    if (existingPromise) return existingPromise;

    const url = `${this.baseUrl}/t/${encodeURIComponent(this.shortCode)}?father=${encodeURIComponent(key)}&format=rows&limit=250`;

    const request = (async () => {
      try {
        // No atar el fetch compartido al AbortSignal de un llamador individual para evitar
        // que un desmontaje rápido (ej. React.StrictMode) aborte la promesa inFlight de otro montaje.
        const response = await this.fetcher(url, {
          method: 'GET',
          headers: { Accept: 'application/json' },
        });
        if (!response.ok) {
          throw new Error(`Error al consultar catálogo DPT (HTTP ${response.status})`);
        }
        const raw: unknown = await response.json();
        const rows = Array.isArray(raw) ? raw : [];
        const nodes: DptNode[] = rows
          .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
          .map((item) => ({
            id: String(item.id ?? '').trim(),
            name: String(item.name ?? '').trim(),
            code: item.code !== undefined && item.code !== null ? String(item.code).trim() : undefined,
            father: item.father !== undefined && item.father !== null ? String(item.father).trim() : null,
          }))
          .filter((node) => node.id.length > 0 && node.name.length > 0);

        this.cache.set(key, nodes);
        return nodes;
      } finally {
        this.inFlight.delete(key);
      }
    })();

    this.inFlight.set(key, request);
    return request;
  }

  /** Limpia la caché en memoria (útil para reintentos manuales o tests). */
  clearCache(): void {
    this.cache.clear();
  }
}
