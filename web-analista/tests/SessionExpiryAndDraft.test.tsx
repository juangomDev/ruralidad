import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Navigate, Route, Routes } from 'react-router';
import { AuthProvider, useAuth } from '../src/context/AuthContext';
import { ThemeProvider } from '../src/context/ThemeContext';
import { ToastProvider } from '../src/context/ToastContext';
import { LoginPage } from '../src/features/auth/LoginPage';
import { NewEntryPage } from '../src/features/new-entry/NewEntryPage';
import {
  clearNewEntryDraft,
  NEW_ENTRY_DRAFT_KEY,
  writeNewEntryDraft,
} from '../src/features/new-entry/newEntryDraftStorage';
import { apiClient, sessionStorageAdapter } from '../src/services/apiClient';
import { authService } from '../src/services/authService';
import { decodeJwtExpMs, isTokenExpiringSoon } from '../src/services/sessionExpiry';
import { clearBrowserStorageAndCaches } from './testStorageUtils';

function makeFakeJwt(expSeconds: number): string {
  const header = btoa(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = btoa(JSON.stringify({ sub: 'u1', exp: expSeconds }));
  return `${header}.${payload}.sig`;
}

describe('Monitor proactivo de vencimiento de token y respaldo de borrador', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearBrowserStorageAndCaches();
    clearNewEntryDraft();
  });

  it('decodifica exp del JWT y detecta tokens vencidos o próximos a vencer', () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const expired = makeFakeJwt(nowSec - 10);
    const soon = makeFakeJwt(nowSec + 30);
    const fresh = makeFakeJwt(nowSec + 3600);

    expect(decodeJwtExpMs(expired)).toBe((nowSec - 10) * 1000);
    expect(decodeJwtExpMs('no-es-jwt')).toBeNull();
    expect(isTokenExpiringSoon(expired)).toBe(true);
    expect(isTokenExpiringSoon(soon)).toBe(true);
    expect(isTokenExpiringSoon(fresh)).toBe(false);
    expect(isTokenExpiringSoon('opaque-token')).toBe(false);
  });

  it('cierra la sesión proactivamente cuando el token venció y falla refresh, mostrando aviso en LoginPage', async () => {
    const nowSec = Math.floor(Date.now() / 1000);
    const expiredToken = makeFakeJwt(nowSec - 5);
    const mockUser = { id: 'u1', username: 'Arold', role: 'MANAGER' };

    sessionStorageAdapter.write({ token: expiredToken, user: mockUser });
    vi.spyOn(authService, 'verifySession').mockResolvedValue(mockUser);
    vi.spyOn(apiClient, 'refreshAccessToken').mockRejectedValue(new Error('Refresh failed'));

    function ProtectedView() {
      const { user } = useAuth();
      if (!user) return <Navigate to="/login" replace state={{ from: '/nueva-solicitud' }} />;
      return <div>Vista protegida</div>;
    }

    render(
      <ThemeProvider initialPreference="light">
        <AuthProvider>
          <MemoryRouter initialEntries={['/nueva-solicitud']}>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/nueva-solicitud" element={<ProtectedView />} />
            </Routes>
          </MemoryRouter>
        </AuthProvider>
      </ThemeProvider>
    );

    expect(await screen.findByTestId('session-expired-notice')).toHaveTextContent(
      /Tu sesión ha expirado/i
    );
    expect(sessionStorageAdapter.read()).toBeNull();
  });

  it('restaura el borrador guardado en sessionStorage y permite descartarlo en NewEntryPage', async () => {
    const user = userEvent.setup();
    writeNewEntryDraft({
      personal: {
        nombres_apellidos: 'Carlos Borrador',
        cedulaPrefix: 'V',
        cedulaNumber: '19876543',
        correo: 'carlos@correo.com',
        entidad_federal: '',
        phoneOperator: '0414',
        phoneNumber: '7654321',
        direccion: 'Calle Principal',
      },
      periodoDraft: {
        anio_inicio: '',
        anio_culminacion: '',
        estado: '',
        municipio: '',
        parroquia: '',
        centro_poblado: '',
        institucion_educativa: '',
      },
      periodos: [
        {
          anio_inicio: 2019,
          anio_culminacion: 2023,
          estado: 'Miranda',
          municipio: 'Guaicaipuro',
          parroquia: 'Los Teques',
          centro_poblado: 'El Jarillo',
          institucion_educativa: 'U.E. El Jarillo',
        },
      ],
    });

    const emptyDptFetcher = vi.fn(async () => new Response('[]', { status: 200 })) as unknown as typeof fetch;
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={['/nueva-solicitud']}>
            <NewEntryPage fetcher={emptyDptFetcher} />
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    );

    expect(screen.getByText(/Se restauró un borrador guardado automáticamente/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/Nombres y Apellidos/i)).toHaveValue('Carlos Borrador');
    expect(screen.getByText('El Jarillo')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Descartar borrador/i }));

    await waitFor(() => {
      expect(screen.getByLabelText(/Nombres y Apellidos/i)).toHaveValue('');
    });
    expect(sessionStorage.getItem(NEW_ENTRY_DRAFT_KEY)).toBeNull();
  });
});
