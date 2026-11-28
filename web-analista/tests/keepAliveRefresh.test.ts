import { describe, it, expect, vi, beforeEach } from 'vitest';
import { AnalystApiClient, sessionStorageAdapter } from '../src/services/apiClient';
import {
  clearKeepAliveCredentials,
  readKeepAliveCredentials,
  saveKeepAliveCredentials,
  setRememberMePreference,
} from '../src/services/sessionKeepAliveStorage';
import { clearBrowserStorageAndCaches } from './testStorageUtils';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('web-analista: Renovación silenciosa keep-alive ante 401', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearBrowserStorageAndCaches();
  });

  it('re-autentica silenciosamente vía /auth/login si /auth/refresh falla y Recuérdame está activo', async () => {
    setRememberMePreference(true);
    saveKeepAliveCredentials({ username: 'Arold', password: 'Arold123*' });
    sessionStorageAdapter.write({
      token: 'expired-jwt',
      user: { id: 'u-1', username: 'Arold', role: 'MANAGER' },
    });

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ detail: 'Token expirado' }, 401))
      .mockResolvedValueOnce(jsonResponse({ detail: 'No cookie' }, 401))
      .mockResolvedValueOnce(jsonResponse({ token: 'fresh-jwt', user: { id: 'u-1', username: 'Arold', role: 'MANAGER' } }, 200))
      .mockResolvedValueOnce(jsonResponse({ ok: true }, 200));

    const client = new AnalystApiClient('http://divulgacion.ine.gob.ve/api/v1', sessionStorageAdapter);
    const result = await client.request<{ ok: boolean }>('/api/v1/forms/solicitud-ruralidad');

    expect(result).toEqual({ ok: true });
    expect(sessionStorageAdapter.getToken()).toBe('fresh-jwt');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('borra las credenciales keep-alive y notifica cierre de sesión si el login silencioso devuelve 401', async () => {
    setRememberMePreference(true);
    saveKeepAliveCredentials({ username: 'Arold', password: 'OldPassword*' });
    sessionStorageAdapter.write({
      token: 'expired-jwt',
      user: { id: 'u-1', username: 'Arold', role: 'MANAGER' },
    });

    vi.spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ detail: 'Token expirado' }, 401))
      .mockResolvedValueOnce(jsonResponse({ detail: 'No cookie' }, 401))
      .mockResolvedValueOnce(jsonResponse({ detail: 'Credenciales inválidas' }, 401));

    const onUnauthorized = vi.fn();
    const client = new AnalystApiClient('http://divulgacion.ine.gob.ve/api/v1', sessionStorageAdapter);
    client.onUnauthorized(onUnauthorized);

    await expect(client.request('/api/v1/forms/solicitud-ruralidad')).rejects.toThrow();
    expect(readKeepAliveCredentials()).toBeNull();
    expect(sessionStorageAdapter.read()).toBeNull();
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('no intenta re-autenticación silenciosa si Recuérdame está desactivado', async () => {
    setRememberMePreference(false);
    clearKeepAliveCredentials();
    sessionStorageAdapter.write({
      token: 'tab-jwt',
      user: { id: 'u-2', username: 'analista', role: 'COLLABORATOR' },
    });

    const fetchMock = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(jsonResponse({ detail: 'Token expirado' }, 401))
      .mockResolvedValueOnce(jsonResponse({ detail: 'No cookie' }, 401));

    const onUnauthorized = vi.fn();
    const client = new AnalystApiClient('http://divulgacion.ine.gob.ve/api/v1', sessionStorageAdapter);
    client.onUnauthorized(onUnauthorized);

    await expect(client.request('/api/v1/forms/solicitud-ruralidad')).rejects.toThrow();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });
});
