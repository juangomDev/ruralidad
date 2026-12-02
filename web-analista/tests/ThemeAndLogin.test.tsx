import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { AppShell } from '../src/components/AppShell';
import { AuthProvider } from '../src/context/AuthContext';
import { ThemeProvider } from '../src/context/ThemeContext';
import { ToastProvider } from '../src/context/ToastContext';
import { THEME_STORAGE_KEY } from '../src/context/themeStorage';
import { LoginPage } from '../src/features/auth/LoginPage';
import { apiClient, SESSION_KEY } from '../src/services/apiClient';
import { authService } from '../src/services/authService';
import { ruralidadApi } from '../src/services/ruralidadApi';
import { clearBrowserStorageAndCaches } from './testStorageUtils';

function renderLogin(initialTheme?: 'light' | 'dark' | 'system') {
  return render(
    <ThemeProvider initialPreference={initialTheme}>
      <AuthProvider>
        <MemoryRouter initialEntries={['/login']}>
          <Routes>
            <Route path="/login" element={<LoginPage />} />
            <Route path="/" element={<div data-testid="home-view">Bandeja</div>} />
          </Routes>
        </MemoryRouter>
      </AuthProvider>
    </ThemeProvider>
  );
}

describe('web-analista: Tema Archivo Editorial y Login Zero-Secret', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearBrowserStorageAndCaches();
    document.documentElement.removeAttribute('data-theme');
  });

  it('alterna entre modo claro y oscuro, aplica data-theme en <html> y persiste en boveda_theme', async () => {
    const user = userEvent.setup();
    renderLogin('light');

    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    const toggleBtn = screen.getByTestId('login-theme-toggle');
    expect(toggleBtn).toHaveTextContent('Modo oscuro');

    await user.click(toggleBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    expect(toggleBtn).toHaveTextContent('Modo claro');

    await user.click(toggleBtn);
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('light');
  });

  it('sincroniza el tema cuando otra pestaña actualiza boveda_theme en storage', async () => {
    renderLogin('light');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');

    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', { key: THEME_STORAGE_KEY, newValue: 'dark' })
      );
    });

    await waitFor(() => {
      expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    });
  });

  it('permite alternar tema desde la cabecera de AppShell', async () => {
    const user = userEvent.setup();
    vi.spyOn(ruralidadApi, 'getFormBySlug').mockRejectedValue(new Error('skip'));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <ThemeProvider initialPreference="light">
        <QueryClientProvider client={qc}>
          <ToastProvider>
            <AuthProvider>
              <MemoryRouter>
                <AppShell>
                  <div>Contenido</div>
                </AppShell>
              </MemoryRouter>
            </AuthProvider>
          </ToastProvider>
        </QueryClientProvider>
      </ThemeProvider>
    );

    const shellToggle = screen.getByTestId('shell-theme-toggle');
    expect(document.documentElement.getAttribute('data-theme')).toBe('light');
    await user.click(shellToggle);
    expect(document.documentElement.getAttribute('data-theme')).toBe('dark');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
  });

  it('purga claves heredadas de localStorage al iniciar y no renderiza checkbox Recuérdame', async () => {
    const user = userEvent.setup();
    localStorage.setItem('ruralidad_keep_alive_auth', 'c2VjcmV0');
    localStorage.setItem('ruralidad_remember_me', 'true');
    localStorage.setItem('ruralidad_remembered_username', 'Arold');
    localStorage.setItem('ruralidad_analyst_session_v1', '{"token":"old"}');

    renderLogin('light');

    expect(localStorage.getItem('ruralidad_keep_alive_auth')).toBeNull();
    expect(localStorage.getItem('ruralidad_remember_me')).toBeNull();
    expect(localStorage.getItem('ruralidad_remembered_username')).toBeNull();
    expect(localStorage.getItem('ruralidad_analyst_session_v1')).toBeNull();
    expect(screen.queryByTestId('remember-me-checkbox')).not.toBeInTheDocument();

    const passInput = screen.getByLabelText('Contraseña') as HTMLInputElement;
    expect(passInput.type).toBe('password');
    await user.click(screen.getByTestId('toggle-password-btn'));
    expect(passInput.type).toBe('text');
  });

  it('guarda únicamente accessToken en sessionStorage sin refreshToken ni secretos en localStorage', async () => {
    const user = userEvent.setup();

    vi.spyOn(apiClient, 'request').mockResolvedValue({
      token: 'jwt-live-1',
      refreshToken: 'ref-should-not-be-stored',
      user: { id: 'u-1', username: 'Arold', role: 'MANAGER' },
    });

    renderLogin('light');
    await user.type(screen.getByLabelText('Usuario'), 'Arold');
    await user.type(screen.getByLabelText('Contraseña'), 'Arold123*');
    await user.click(screen.getByTestId('login-submit-btn'));

    expect(await screen.findByTestId('home-view')).toBeInTheDocument();
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(localStorage.getItem('ruralidad_keep_alive_auth')).toBeNull();

    const stored = sessionStorage.getItem(SESSION_KEY) ?? '';
    expect(stored).toContain('jwt-live-1');
    expect(stored).not.toContain('ref-should-not-be-stored');
    expect(stored).not.toContain('Arold123*');
  });

  it('limpia sesión en sessionStorage al ejecutar authService.logout()', async () => {
    sessionStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ token: 'jwt-live-1', user: { id: 'u-1', username: 'Arold', role: 'MANAGER' } })
    );
    vi.spyOn(apiClient, 'request').mockResolvedValue(undefined);

    await authService.logout();

    expect(sessionStorage.getItem(SESSION_KEY)).toBeNull();
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });
});
