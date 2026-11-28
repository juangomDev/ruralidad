import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  AnalystApiClient,
  ApiError,
  type SessionStoreAdapter,
} from '../src/services/apiClient';

function jsonResponse(body: unknown, status = 200, headers?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

function createMemorySessionStore(initialToken: string | null = 'jwt-initial', initialRefresh?: string) {
  let token = initialToken;
  let refreshToken = initialRefresh ?? null;

  const store: SessionStoreAdapter = {
    getToken: () => token,
    getRefreshToken: () => refreshToken,
    setToken: (nextToken, nextRefresh) => {
      token = nextToken;
      if (nextRefresh) refreshToken = nextRefresh;
    },
    clearSession: () => {
      token = null;
      refreshToken = null;
    },
  };
  return store;
}

describe('web-analista/AnalystApiClient: contratos HTTP, cola de refresh y descargas', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('deduplica refreshAccessToken en una sola llamada cuando dos peticiones paralelas reciben 401', async () => {
    const store = createMemorySessionStore('jwt-expired', 'ref-1');
    let refreshCount = 0;

    let releaseRefresh!: (res: Response) => void;
    const refreshGate = new Promise<Response>((res) => {
      releaseRefresh = res;
    });

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/api/v1/auth/refresh')) {
        refreshCount += 1;
        const headers = init?.headers as Record<string, string>;
        expect(headers['x-refresh-token']).toBe('ref-1');
        return refreshGate;
      }
      const authHeader = new Headers(init?.headers).get('Authorization');
      if (authHeader === 'Bearer jwt-expired') {
        return jsonResponse({ detail: 'Expired' }, 401);
      }
      return jsonResponse({ endpoint: url }, 200);
    });

    const client = new AnalystApiClient('http://divulgacion.ine.gob.ve/api/v1', store);
    const reqA = client.request<{ endpoint: string }>('/api/v1/forms/a');
    const reqB = client.request<{ endpoint: string }>('/api/v1/forms/b');

    await vi.waitFor(() => {
      expect(refreshCount).toBe(1);
    });

    releaseRefresh(jsonResponse({ token: 'jwt-fresh', refreshToken: 'ref-2' }, 200));

    const [resA, resB] = await Promise.all([reqA, reqB]);
    expect(resA.endpoint).toContain('/api/v1/forms/a');
    expect(resB.endpoint).toContain('/api/v1/forms/b');
    expect(refreshCount).toBe(1);
    expect(store.getToken()).toBe('jwt-fresh');
    expect(store.getRefreshToken?.()).toBe('ref-2');
    expect(fetchMock).toHaveBeenCalledTimes(5); // 2 initial 401 + 1 refresh + 2 retries
  });

  it('no resucita la sesión si clearSession() ocurre mientras refreshAccessToken está en vuelo', async () => {
    const store = createMemorySessionStore('jwt-expired');
    let releaseRefresh!: (res: Response) => void;

    vi.spyOn(globalThis, 'fetch').mockImplementationOnce(
      () =>
        new Promise<Response>((res) => {
          releaseRefresh = res;
        })
    );

    const client = new AnalystApiClient('http://divulgacion.ine.gob.ve/api/v1', store);
    const refreshPromise = client.refreshAccessToken();

    // Usuario cierra sesión antes de que termine el refresh
    store.clearSession();
    releaseRefresh(jsonResponse({ token: 'jwt-zombie' }, 200));

    await expect(refreshPromise).rejects.toMatchObject({
      status: 401,
      code: 'SESSION_CLEARED',
    });
    expect(store.getToken()).toBeNull();
  });

  it('maneja 204 No Content, decodifica RFC 7807 ProblemDetails y omite Content-Type en FormData', async () => {
    const store = createMemorySessionStore('jwt-ok');
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(
        jsonResponse(
          {
            title: 'Conflict',
            detail: 'Solicitud ya sellada',
            code: 'ALREADY_RESOLVED',
          },
          409
        )
      )
      .mockResolvedValueOnce(jsonResponse({ id: 'tbl-1' }, 201));

    const client = new AnalystApiClient('http://divulgacion.ine.gob.ve/api/v1', store);

    const noContent = await client.request<void>('/api/v1/forms/1/subscribe', { method: 'DELETE' });
    expect(noContent).toBeUndefined();

    await expect(
      client.request('/api/v1/forms/entries/e1/resolve', { method: 'PATCH', body: '{}' })
    ).rejects.toEqual(expect.objectContaining<Partial<ApiError>>({
      status: 409,
      code: 'ALREADY_RESOLVED',
      detail: 'Solicitud ya sellada',
    }));

    const fd = new FormData();
    fd.append('folderId', 'f-1');
    await client.request('/api/v1/tables', { method: 'POST', body: fd });

    const uploadHeaders = new Headers(fetchMock.mock.calls[2][1]?.headers);
    expect(uploadHeaders.has('Content-Type')).toBe(false);
    expect(uploadHeaders.get('Authorization')).toBe('Bearer jwt-ok');
  });

  it('download() decodifica filename UTF-8 desde Content-Disposition y reintenta tras 401', async () => {
    const store = createMemorySessionStore('jwt-expired');

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ detail: 'Expired' }, 401))
      .mockResolvedValueOnce(jsonResponse({ token: 'jwt-new' }, 200))
      .mockResolvedValueOnce(
        new Response('xlsx-bytes', {
          status: 200,
          headers: {
            'Content-Disposition': "attachment; filename*=UTF-8''ruralidad%202026.xlsx",
          },
        })
      );

    const client = new AnalystApiClient('http://divulgacion.ine.gob.ve/api/v1', store);
    const result = await client.download('/api/v1/forms/1/export?format=xlsx', 'fallback.xlsx');

    expect(result.filename).toBe('ruralidad 2026.xlsx');
    expect(result.blob.size).toBe(10);
    expect(store.getToken()).toBe('jwt-new');
  });
});
