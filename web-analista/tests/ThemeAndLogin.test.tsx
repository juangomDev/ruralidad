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
import {
  KEEP_ALIVE_KEYS,
  readKeepAliveCredentials,
  saveKeepAliveCredentials,
  saveRememberedUsername,
} from '../src/services/sessionKeepAliveStorage';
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

describe('web-analista: Tema Archivo Editorial y Login con Recuérdame', () => {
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

  it('pre-rellena el usuario recordado y alterna visibilidad de la contraseña', async () => {
    const user = userEvent.setup();
    saveRememberedUsername('Arold', true);
    renderLogin('light');

    const userInput = screen.getByLabelText('Usuario') as HTMLInputElement;
    const passInput = screen.getByLabelText('Contraseña') as HTMLInputElement;
    const rememberCheckbox = screen.getByTestId('remember-me-checkbox') as HTMLInputElement;

    expect(userInput.value).toBe('Arold');
    expect(rememberCheckbox.checked).toBe(true);
    expect(passInput.type).toBe('password');

    await user.click(screen.getByTestId('toggle-password-btn'));
    expect(passInput.type).toBe('text');
  });

  it('guarda sesión en localStorage y credenciales keep-alive cuando Recuérdame está activo', async () => {
    const user = userEvent.setup();
    saveRememberedUsername('Arold', true);

    vi.spyOn(apiClient, 'request').mockResolvedValue({
      token: 'jwt-live-1',
      refreshToken: 'ref-1',
      user: { id: 'u-1', username: 'Arold', role: 'MANAGER' },
    });

    renderLogin('light');
    await user.type(screen.getByLabelText('Contraseña'), 'Arold123*');
    await user.click(screen.getByTestId('login-submit-btn'));

    expect(await screen.findByTestId('home-view')).toBeInTheDocument();
    expect(localStorage.getItem(SESSION_KEY)).toContain('jwt-live-1');
    expect(sessionStorage.getItem(SESSION_KEY)).toBeNull();
    expect(localStorage.getItem(KEEP_ALIVE_KEYS.REMEMBERED_USERNAME)).toBe('Arold');
    expect(readKeepAliveCredentials()).toEqual({ username: 'Arold', password: 'Arold123*' });
  });

  it('limpia sesión local y credenciales keep-alive al ejecutar authService.logout()', async () => {
    saveRememberedUsername('Arold', true);
    saveKeepAliveCredentials({ username: 'Arold', password: 'Arold123*' });
    localStorage.setItem(
      SESSION_KEY,
      JSON.stringify({ token: 'jwt-live-1', user: { id: 'u-1', username: 'Arold', role: 'MANAGER' } })
    );
    vi.spyOn(apiClient, 'request').mockResolvedValue(undefined);

    await authService.logout();

    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(readKeepAliveCredentials()).toBeNull();
  });

  it('guarda la sesión solo en sessionStorage y limpia keep-alive cuando Recuérdame está desmarcado', async () => {
    const user = userEvent.setup();
    saveRememberedUsername('Arold', true);

    vi.spyOn(apiClient, 'request').mockResolvedValue({
      token: 'jwt-tab-only',
      user: { id: 'u-2', username: 'analista1', role: 'COLLABORATOR' },
    });

    renderLogin('light');

    const userInput = screen.getByLabelText('Usuario');
    const passInput = screen.getByLabelText('Contraseña');
    const rememberCheckbox = screen.getByTestId('remember-me-checkbox');

    await user.clear(userInput);
    await user.type(userInput, 'analista1');
    await user.type(passInput, 'Clave123*');
    await user.click(rememberCheckbox);
    await user.click(screen.getByTestId('login-submit-btn'));

    expect(await screen.findByTestId('home-view')).toBeInTheDocument();
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(sessionStorage.getItem(SESSION_KEY)).toContain('jwt-tab-only');
    expect(localStorage.getItem(KEEP_ALIVE_KEYS.REMEMBER_ME)).toBe('false');
    expect(localStorage.getItem(KEEP_ALIVE_KEYS.REMEMBERED_USERNAME)).toBeNull();
    expect(readKeepAliveCredentials()).toBeNull();
  });
});
