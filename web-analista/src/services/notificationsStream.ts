import { apiClient, sessionStorageAdapter } from './apiClient';

export interface LiveNotificationPayload {
  id?: string;
  type?: string;
  title?: string;
  message?: string;
  resourceId?: string;
}

export interface StreamOptions {
  onNotification: (payload: LiveNotificationPayload) => void;
  onStatusChange?: (status: 'connecting' | 'live' | 'offline') => void;
}

function parseSseChunk(block: string): { event: string; data: string } | null {
  const lines = block.split('\n');
  let event = 'message';
  const dataLines: string[] = [];

  for (const line of lines) {
    if (!line || line.startsWith(':')) continue;
    const idx = line.indexOf(':');
    const field = idx === -1 ? line : line.slice(0, idx);
    const val = idx === -1 ? '' : line.slice(idx + 1).replace(/^ /, '');
    if (field === 'event') event = val || 'message';
    else if (field === 'data') dataLines.push(val);
  }

  if (dataLines.length === 0) return null;
  return { event, data: dataLines.join('\n') };
}

/**
 * Cliente SSE autenticado vía `fetch` + `ReadableStream` con `Authorization: Bearer`
 * y reconexión exponencial (1s -> 30s).
 */
export function connectLiveNotifications(options: StreamOptions): () => void {
  let disposed = false;
  let retryMs = 1500;
  let retryTimer: ReturnType<typeof setTimeout> | null = null;
  let activeController: AbortController | null = null;
  let refreshedOnce = false;

  const scheduleReconnect = () => {
    if (disposed) return;
    const wait = retryMs;
    retryMs = Math.min(30_000, retryMs * 2);
    retryTimer = setTimeout(() => {
      retryTimer = null;
      void open();
    }, wait);
  };

  const open = async (): Promise<void> => {
    if (disposed) return;
    const token = sessionStorageAdapter.getToken();
    if (!token) {
      options.onStatusChange?.('offline');
      return;
    }

    options.onStatusChange?.('connecting');
    const controller = new AbortController();
    activeController = controller;

    try {
      const response = await fetch(apiClient.resolveUrl('/api/v1/notifications/stream'), {
        method: 'GET',
        credentials: 'include',
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: 'text/event-stream',
          'Cache-Control': 'no-cache',
        },
        signal: controller.signal,
      });

      if (response.status === 401 && !refreshedOnce) {
        refreshedOnce = true;
        await apiClient.refreshAccessToken();
        if (!disposed) void open();
        return;
      }

      if (!response.ok || !response.body) {
        throw new Error(`SSE HTTP ${response.status}`);
      }

      retryMs = 1500;
      refreshedOnce = false;
      options.onStatusChange?.('live');

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';
      let pendingCr = false;

      while (!disposed) {
        const { done, value } = await reader.read();
        if (done) break;
        let chunk = decoder.decode(value, { stream: true });
        if (pendingCr) {
          if (chunk.startsWith('\n')) {
            chunk = chunk.slice(1);
          }
          pendingCr = false;
        }
        if (chunk.endsWith('\r')) {
          pendingCr = true;
          chunk = `${chunk.slice(0, -1)}\n`;
        }
        buffer += chunk.replace(/\r\n?/g, '\n');

        let sep = buffer.indexOf('\n\n');
        while (sep !== -1) {
          const block = buffer.slice(0, sep);
          buffer = buffer.slice(sep + 2);
          const parsed = parseSseChunk(block);
          if (parsed && (parsed.event === 'notification' || parsed.event === 'message')) {
            try {
              const raw = JSON.parse(parsed.data) as Record<string, unknown>;
              const notif = (raw.notification as LiveNotificationPayload | undefined) ?? (raw as LiveNotificationPayload);
              options.onNotification(notif);
            } catch {
              // Ignora mensajes no-JSON
            }
          }
          sep = buffer.indexOf('\n\n');
        }
      }

      if (!disposed) {
        options.onStatusChange?.('offline');
        scheduleReconnect();
      }
    } catch {
      if (!disposed) {
        options.onStatusChange?.('offline');
        scheduleReconnect();
      }
    } finally {
      if (activeController === controller) activeController = null;
    }
  };

  void open();

  return () => {
    disposed = true;
    if (retryTimer) clearTimeout(retryTimer);
    activeController?.abort();
  };
}
