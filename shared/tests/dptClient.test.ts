import { describe, it, expect, vi } from 'vitest';
import { DptClient, normalizeApiBaseUrl } from '../src/dptClient';

describe('shared/dptClient', () => {
  it('normaliza URL base sin recortar el prefijo /api/v1 del proxy inverso', () => {
    expect(normalizeApiBaseUrl('http://divulgacion.ine.gob.ve/api/v1///')).toBe(
      'http://divulgacion.ine.gob.ve/api/v1'
    );
    expect(normalizeApiBaseUrl('http://localhost:8080/')).toBe('http://localhost:8080');
  });

  it('consulta DPT con father correcto y cachea respuestas por padre', async () => {
    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('father=root-id')) {
        return new Response(
          JSON.stringify([
            { id: 'est-15', name: 'Miranda', code: '15', father: 'root-id' },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify([
          { id: 'mun-1', name: 'Pedro Gual', code: '1501', father: 'est-15' },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    });

    const client = new DptClient({
      apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
      shortCode: 'LbSczxHwXc',
      rootId: 'root-id',
      fetcher: mockFetch as unknown as typeof fetch,
    });

    const first = await client.getStates();
    const second = await client.getStates();
    expect(first).toHaveLength(1);
    expect(first[0].code).toBe('15');
    expect(second).toBe(first);
    expect(mockFetch).toHaveBeenCalledTimes(1);
    expect(String(mockFetch.mock.calls[0][0])).toBe(
      'http://divulgacion.ine.gob.ve/api/v1/t/LbSczxHwXc?father=root-id&format=rows&limit=250'
    );

    const munis = await client.getChildren('est-15');
    expect(munis[0].name).toBe('Pedro Gual');
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('deduplica peticiones concurrentes inFlight para el mismo fatherId', async () => {
    let resolveFetch!: (res: Response) => void;
    const mockFetch = vi.fn(
      () =>
        new Promise<Response>((res) => {
          resolveFetch = res;
        })
    );

    const client = new DptClient({
      apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
      shortCode: 'LbSczxHwXc',
      rootId: 'root-id',
      fetcher: mockFetch as unknown as typeof fetch,
    });

    const p1 = client.getChildren('est-15');
    const p2 = client.getChildren('est-15');
    expect(mockFetch).toHaveBeenCalledTimes(1);

    resolveFetch(
      new Response(JSON.stringify([{ id: 'mun-1', name: 'Guaicaipuro', code: '1506' }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toEqual([{ id: 'mun-1', name: 'Guaicaipuro', code: '1506', father: null }]);
    expect(r2).toBe(r1);
  });

  it('no cachea respuestas fallidas, filtra filas malformadas y permite reintentar tras clearCache', async () => {
    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response('Server Error', { status: 500 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            null,
            { id: '', name: 'Sin ID' },
            { id: 'mun-ok', name: '  Iribarren  ', code: ' 1303 ', father: 'est-13' },
          ]),
          { status: 200, headers: { 'Content-Type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify([{ id: 'mun-fresh', name: 'Palavecino', code: '1306' }]), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      );

    const client = new DptClient({
      apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
      shortCode: 'LbSczxHwXc',
      rootId: 'root-id',
      fetcher: mockFetch as unknown as typeof fetch,
    });

    await expect(client.getChildren('est-13')).rejects.toThrow('HTTP 500');

    const recovered = await client.getChildren('est-13');
    expect(recovered).toEqual([
      { id: 'mun-ok', name: 'Iribarren', code: '1303', father: 'est-13' },
    ]);

    client.clearCache();
    const fresh = await client.getChildren('est-13');
    expect(fresh).toEqual([{ id: 'mun-fresh', name: 'Palavecino', code: '1306', father: null }]);
    expect(mockFetch).toHaveBeenCalledTimes(3);
  });

  it('no aborta una petición inFlight compartida cuando el primer llamador dispara abort() (React.StrictMode)', async () => {
    let resolveFetch!: (res: Response) => void;
    const mockFetch = vi.fn(
      (_input: RequestInfo | URL, init?: RequestInit) =>
        new Promise<Response>((res, rej) => {
          init?.signal?.addEventListener('abort', () => {
            rej(new DOMException('signal is aborted without reason', 'AbortError'));
          });
          resolveFetch = res;
        })
    );

    const client = new DptClient({
      apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
      shortCode: 'LbSczxHwXc',
      rootId: 'root-id',
      fetcher: mockFetch as unknown as typeof fetch,
    });

    const controller1 = new AbortController();
    const controller2 = new AbortController();

    const p1 = client.getStates(controller1.signal);
    controller1.abort();
    const p2 = client.getStates(controller2.signal);

    resolveFetch(
      new Response(JSON.stringify([{ id: 'est-01', name: 'Distrito Capital', code: '01' }]), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toHaveLength(1);
    expect(r2).toEqual([{ id: 'est-01', name: 'Distrito Capital', code: '01', father: null }]);
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });
});
