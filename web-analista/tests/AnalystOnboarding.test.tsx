import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppShell } from '../src/components/AppShell';
import { ThemeProvider } from '../src/context/ThemeContext';
import { ToastProvider } from '../src/context/ToastContext';
import type { AuthUser } from '../src/services/authService';
import { ruralidadApi } from '../src/services/ruralidadApi';

let mockUser: AuthUser = {
  id: 'u-col-1',
  username: 'maria_perez',
  role: 'COLLABORATOR',
  profile: null,
};
let mockUpdateOwnProfile = vi.fn();

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    checking: false,
    login: vi.fn(),
    logout: vi.fn(),
    updateOwnProfile: mockUpdateOwnProfile,
  }),
  useOptionalAuth: () => ({
    user: mockUser,
    checking: false,
    login: vi.fn(),
    logout: vi.fn(),
    updateOwnProfile: mockUpdateOwnProfile,
  }),
}));

vi.mock('../src/services/notificationsStream', () => ({
  connectLiveNotifications: () => () => {},
}));

function renderShell() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <ThemeProvider initialPreference="light">
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter>
            <AppShell>
              <div data-testid="shell-body">Contenido</div>
            </AppShell>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    </ThemeProvider>
  );
}

describe('Onboarding de Analistas (User.profile Write-Once) y visibilidad RBAC de Gerencias', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockUpdateOwnProfile = vi.fn();
    vi.spyOn(ruralidadApi, 'getFormBySlug').mockResolvedValue({
      id: 'form-1',
      slug: 'solicitud-ruralidad',
      title: 'Solicitud de Constancia de Ruralidad',
      folderId: 'folder-sol-1',
      allowedResolutionStates: ['VALID', 'INVALID'],
      createdAt: '2026-12-01T00:00:00.000Z',
    });
    vi.spyOn(ruralidadApi, 'getSubscription').mockResolvedValue({ subscribed: false });
  });

  afterEach(() => {
    cleanup();
  });

  it('COLLABORATOR sin User.profile ve el modal obligatorio, no ve Gerencias y guarda vía PATCH /auth/profile', async () => {
    mockUser = { id: 'u-col-1', username: 'maria_perez', role: 'COLLABORATOR', profile: null };
    mockUpdateOwnProfile.mockImplementation(async (profile: Record<string, unknown>) => {
      mockUser = { ...mockUser, profile };
      return mockUser;
    });

    const { rerender } = renderShell();

    expect(await screen.findByTestId('analyst-onboarding-modal')).toBeInTheDocument();
    expect(screen.queryByTestId('open-gerencias-btn')).not.toBeInTheDocument();

    fireEvent.change(screen.getByTestId('onboarding-fullname-input'), {
      target: { value: 'María Pérez' },
    });
    expect((screen.getByTestId('onboarding-initials-input') as HTMLInputElement).value).toBe('mp');

    fireEvent.change(screen.getByTestId('onboarding-entity-select'), {
      target: { value: '13' },
    });
    fireEvent.click(screen.getByTestId('onboarding-submit-btn'));

    await waitFor(() => {
      expect(mockUpdateOwnProfile).toHaveBeenCalledWith(
        expect.objectContaining({
          fullName: 'María Pérez',
          initials: 'mp',
          entityCode: '13',
        })
      );
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    rerender(
      <ThemeProvider initialPreference="light">
        <QueryClientProvider client={qc}>
          <ToastProvider>
            <MemoryRouter>
              <AppShell>
                <div data-testid="shell-body">Contenido</div>
              </AppShell>
            </MemoryRouter>
          </ToastProvider>
        </QueryClientProvider>
      </ThemeProvider>
    );

    await waitFor(() => {
      expect(screen.queryByTestId('analyst-onboarding-modal')).not.toBeInTheDocument();
    });
  });

  it('MANAGER no ve el modal de onboarding y sí ve el botón Gerencias', async () => {
    mockUser = { id: 'u-mgr-1', username: 'Arold', role: 'MANAGER', profile: null };

    renderShell();

    expect(await screen.findByTestId('open-gerencias-btn')).toBeInTheDocument();
    expect(screen.queryByTestId('analyst-onboarding-modal')).not.toBeInTheDocument();
  });
});
