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

function createMemorySessionStore(initialToken: string | null = 'jwt-initial') {
  let token = initialToken;

  const store: SessionStoreAdapter = {
    getToken: () => token,
    setToken: (nextToken) => {
      token = nextToken;
    },
    clearSession: () => {
      token = null;
    },
  };
  return store;
}

describe('web-analista/AnalystApiClient: contratos HTTP, cola de refresh Zero-Secret y descargas', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    localStorage.clear();
    sessionStorage.clear();
  });

  it('deduplica refreshAccessToken en una sola llamada sin x-refresh-token cuando dos peticiones paralelas reciben 401', async () => {
    const store = createMemorySessionStore('jwt-expired');
    let refreshCount = 0;

    let releaseRefresh!: (res: Response) => void;
    const refreshGate = new Promise<Response>((res) => {
      releaseRefresh = res;
    });

    const fetchMock = vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (url.endsWith('/auth/refresh')) {
        refreshCount += 1;
        const headers = new Headers(init?.headers);
        expect(headers.has('x-refresh-token')).toBe(false);
        return refreshGate;
      }
      const authHeader = new Headers(init?.headers).get('Authorization');
      if (authHeader === 'Bearer jwt-expired') {
        return jsonResponse({ detail: 'Expired' }, 401);
      }
      return jsonResponse({ endpoint: url }, 200);
    });

    const client = new AnalystApiClient('http://divulgacion.ine.gob.ve/api/v1', store);
    const reqA = client.request<{ endpoint: string }>('/forms/a');
    const reqB = client.request<{ endpoint: string }>('/forms/b');

    await vi.waitFor(() => {
      expect(refreshCount).toBe(1);
    });

    releaseRefresh(jsonResponse({ token: 'jwt-fresh' }, 200));

    const [resA, resB] = await Promise.all([reqA, reqB]);
    expect(resA.endpoint).toContain('/forms/a');
    expect(resB.endpoint).toContain('/forms/b');
    expect(refreshCount).toBe(1);
    expect(store.getToken()).toBe('jwt-fresh');
    expect(fetchMock).toHaveBeenCalledTimes(5);
  });

  it('cierra sesión de inmediato ante 401 SESSION_REVOKED sin intentar refresh ni re-login', async () => {
    const store = createMemorySessionStore('jwt-revoked');
    const onUnauthorized = vi.fn();
    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ detail: 'Sesión revocada', code: 'SESSION_REVOKED' }, 401));

    const client = new AnalystApiClient('http://divulgacion.ine.gob.ve/api/v1', store);
    client.onUnauthorized(onUnauthorized);

    await expect(client.request('/forms/solicitud-ruralidad')).rejects.toMatchObject({
      status: 401,
      code: 'SESSION_REVOKED',
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(store.getToken()).toBeNull();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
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

    const noContent = await client.request<void>('/forms/1/subscribe', { method: 'DELETE' });
    expect(noContent).toBeUndefined();

    await expect(
      client.request('/forms/entries/e1/resolve', { method: 'PATCH', body: '{}' })
    ).rejects.toEqual(expect.objectContaining<Partial<ApiError>>({
      status: 409,
      code: 'ALREADY_RESOLVED',
      detail: 'Solicitud ya sellada',
    }));

    const fd = new FormData();
    fd.append('folderId', 'f-1');
    await client.request('/tables', { method: 'POST', body: fd });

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
    const result = await client.download('/forms/1/export?format=xlsx', 'fallback.xlsx');

    expect(result.filename).toBe('ruralidad 2026.xlsx');
    expect(result.blob.size).toBe(10);
    expect(store.getToken()).toBe('jwt-new');
  });
});
