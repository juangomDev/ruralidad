import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { apiClient, sessionStorageAdapter } from '../src/services/apiClient';
import { connectLiveNotifications } from '../src/services/notificationsStream';
import { clearBrowserStorageAndCaches } from './testStorageUtils';

function makeStreamResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { 'Content-Type': 'text/event-stream' },
  });
}

describe('web-analista/notificationsStream (SSE)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearBrowserStorageAndCaches();
    sessionStorageAdapter.write({
      token: 'jwt-valid',
      user: { id: 'u-1', username: 'Arold', role: 'MANAGER' },
    });
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('reconstruye correctamente eventos SSE cuando CRLF (\\r\\n) se divide entre dos chunks sin partir el frame ni filtrar pings', async () => {
    const received: unknown[] = [];
    const statuses: string[] = [];

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      makeStreamResponse([
        'event: ping\r',
        '\ndata: {"type":"PING_MUST_BE_IGNORED"}\r\n\r\n',
        'event: notification\ndata: {"notification":{"type":"FORM_ENTRY_NEW",\r',
        '\ndata: "resourceId":"entry-42"}}\r\n\r\n',
      ])
    );

    const dispose = connectLiveNotifications({
      onNotification: (payload) => received.push(payload),
      onStatusChange: (status) => statuses.push(status),
    });

    await vi.waitFor(() => {
      expect(received).toHaveLength(1);
    });

    expect(received).toEqual([
      {
        type: 'FORM_ENTRY_NEW',
        resourceId: 'entry-42',
      },
    ]);
    expect(statuses).toContain('live');
    dispose();
  });

  it('ignora eventos ping/no-JSON y procesa múltiples notificaciones en el mismo stream', async () => {
    const received: unknown[] = [];

    vi.spyOn(globalThis, 'fetch').mockResolvedValueOnce(
      makeStreamResponse([
        ': heartbeat\n\n',
        'event: ping\ndata: ok\n\n',
        'event: message\ndata: not-valid-json\n\n',
        'data: {"type":"FORM_ENTRY_RESOLVED","resourceId":"entry-99"}\n\n',
      ])
    );

    const dispose = connectLiveNotifications({
      onNotification: (payload) => received.push(payload),
    });

    await vi.waitFor(() => {
      expect(received).toHaveLength(1);
    });
    expect(received[0]).toEqual({
      type: 'FORM_ENTRY_RESOLVED',
      resourceId: 'entry-99',
    });
    dispose();
  });

  it('refresca el token una sola vez ante HTTP 401 y reconecta con el nuevo JWT', async () => {
    const received: unknown[] = [];
    const refreshSpy = vi.spyOn(apiClient, 'refreshAccessToken').mockImplementation(async () => {
      sessionStorageAdapter.setToken('jwt-refreshed');
      return 'jwt-refreshed';
    });

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }))
      .mockResolvedValueOnce(
        makeStreamResponse(['event: notification\ndata: {"type":"FORM_ENTRY_NEW"}\n\n'])
      );

    const dispose = connectLiveNotifications({
      onNotification: (payload) => received.push(payload),
    });

    await vi.waitFor(() => {
      expect(received).toHaveLength(1);
    });

    expect(refreshSpy).toHaveBeenCalledTimes(1);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    const secondHeaders = fetchSpy.mock.calls[1][1]?.headers as Record<string, string>;
    expect(secondHeaders.Authorization).toBe('Bearer jwt-refreshed');
    dispose();
  });

  it('queda en offline sin abrir fetch cuando no hay token y dispose() cancela reconexiones', async () => {
    vi.useFakeTimers();
    sessionStorageAdapter.clearSession();

    const statuses: string[] = [];
    const fetchSpy = vi.spyOn(globalThis, 'fetch');

    const disposeNoToken = connectLiveNotifications({
      onNotification: () => {},
      onStatusChange: (s) => statuses.push(s),
    });
    expect(statuses).toEqual(['offline']);
    expect(fetchSpy).not.toHaveBeenCalled();
    disposeNoToken();

    // Con token pero error de red: dispose() debe evitar que el temporizador dispare otro fetch
    sessionStorageAdapter.write({
      token: 'jwt-valid',
      user: { id: 'u-1', username: 'Arold', role: 'MANAGER' },
    });
    fetchSpy.mockRejectedValueOnce(new Error('network down'));

    const disposeRetry = connectLiveNotifications({
      onNotification: () => {},
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    disposeRetry();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});
