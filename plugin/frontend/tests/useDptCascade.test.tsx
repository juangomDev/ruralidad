import { act, renderHook, waitFor } from '@testing-library/react';
import { StrictMode } from 'react';
import { describe, expect, it, vi } from 'vitest';
import { useDptCascade } from '../src/hooks/useDptCascade';

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('plugin/useDptCascade: concurrencia y limpieza de cascada DPT', () => {
  it('carga estados en StrictMode sin reutilizar una petición abortada durante la inicialización', async () => {
    const response = createDeferred<Response>();
    const fetcher = vi.fn((_input: RequestInfo | URL, init?: RequestInit) => {
      const request = new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener(
          'abort',
          () => reject(new DOMException('signal is aborted without reason', 'AbortError')),
          { once: true }
        );
      });
      return Promise.race([request, response.promise]);
    });

    const { result } = renderHook(
      () =>
        useDptCascade({
          apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
          shortCode: 'LbSczxHwXc',
          rootId: 'root-1',
          fetcher: fetcher as unknown as typeof fetch,
        }),
      { wrapper: StrictMode }
    );

    await act(async () => {
      response.resolve(
        jsonResponse([{ id: 'st-15', name: 'Miranda', code: '15', father: 'root-1' }])
      );
      await response.promise;
    });

    await waitFor(() => {
      expect(result.current.states.map((state) => state.name)).toEqual(['Miranda']);
      expect(result.current.statesError).toBeNull();
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher.mock.calls[0][1]?.signal).toBeUndefined();
  });

  it('descarta respuestas lentas de un estado anterior cuando el usuario cambia rápido a otro estado', async () => {
    const slowMiranda = createDeferred<Response>();
    const fastLara = createDeferred<Response>();

    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('father=root-1')) {
        return jsonResponse([
          { id: 'st-15', name: 'Miranda', code: '15', father: 'root-1' },
          { id: 'st-13', name: 'Lara', code: '13', father: 'root-1' },
        ]);
      }
      if (url.includes('father=st-15')) return slowMiranda.promise;
      if (url.includes('father=st-13')) return fastLara.promise;
      return jsonResponse([]);
    });

    const { result } = renderHook(() =>
      useDptCascade({
        apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
        shortCode: 'LbSczxHwXc',
        rootId: 'root-1',
        fetcher: fetcher as unknown as typeof fetch,
      })
    );

    await waitFor(() => {
      expect(result.current.states).toHaveLength(2);
    });

    // Selecciona Miranda (lento) y de inmediato cambia a Lara (rápido)
    let mirandaPromise!: Promise<void>;
    let laraPromise!: Promise<void>;
    act(() => {
      mirandaPromise = result.current.selectStateByName('Miranda');
      laraPromise = result.current.selectStateByName('Lara');
    });

    // Lara resuelve primero
    await act(async () => {
      fastLara.resolve(
        jsonResponse([{ id: 'mun-ir', name: 'Iribarren', code: '1303', father: 'st-13' }])
      );
      await laraPromise;
    });
    expect(result.current.municipalities.map((m) => m.name)).toEqual(['Iribarren']);

    // Luego llega la respuesta obsoleta de Miranda: NO debe sobrescribir a Lara
    await act(async () => {
      slowMiranda.resolve(
        jsonResponse([{ id: 'mun-pg', name: 'Pedro Gual', code: '1501', father: 'st-15' }])
      );
      await mirandaPromise;
    });
    expect(result.current.municipalities.map((m) => m.name)).toEqual(['Iribarren']);
    expect(result.current.loadingMunicipalities).toBe(false);
  });

  it('descarta respuestas lentas de parroquias cuando el usuario cambia rápido de municipio', async () => {
    const slowMun1 = createDeferred<Response>();
    const fastMun2 = createDeferred<Response>();

    const fetcher = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes('father=root-1')) {
        return jsonResponse([{ id: 'st-13', name: 'Lara', code: '13', father: 'root-1' }]);
      }
      if (url.includes('father=st-13')) {
        return jsonResponse([
          { id: 'mun-1', name: 'Iribarren', code: '1303', father: 'st-13' },
          { id: 'mun-2', name: 'Palavecino', code: '1306', father: 'st-13' },
        ]);
      }
      if (url.includes('father=mun-1')) return slowMun1.promise;
      if (url.includes('father=mun-2')) return fastMun2.promise;
      return jsonResponse([]);
    });

    const { result } = renderHook(() =>
      useDptCascade({
        apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
        shortCode: 'LbSczxHwXc',
        rootId: 'root-1',
        fetcher: fetcher as unknown as typeof fetch,
      })
    );

    await waitFor(() => expect(result.current.states).toHaveLength(1));
    await act(async () => {
      await result.current.selectStateByName('Lara');
    });

    let firstParishReq!: Promise<void>;
    let secondParishReq!: Promise<void>;
    act(() => {
      firstParishReq = result.current.selectMunicipalityByName('Iribarren');
      secondParishReq = result.current.selectMunicipalityByName('Palavecino');
    });

    await act(async () => {
      fastMun2.resolve(
        jsonResponse([{ id: 'par-cab', name: 'Cabudare', code: '130601', father: 'mun-2' }])
      );
      await secondParishReq;
    });
    expect(result.current.parishes.map((p) => p.name)).toEqual(['Cabudare']);

    await act(async () => {
      slowMun1.resolve(
        jsonResponse([{ id: 'par-cat', name: 'Catedral', code: '130301', father: 'mun-1' }])
      );
      await firstParishReq;
    });
    expect(result.current.parishes.map((p) => p.name)).toEqual(['Cabudare']);
    expect(result.current.loadingParishes).toBe(false);
  });
});
