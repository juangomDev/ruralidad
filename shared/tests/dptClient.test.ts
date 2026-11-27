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
});
