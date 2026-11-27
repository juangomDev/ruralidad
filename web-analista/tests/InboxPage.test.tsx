import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ToastProvider } from '../src/context/ToastContext';
import { InboxPage } from '../src/features/inbox/InboxPage';
import { ruralidadApi } from '../src/services/ruralidadApi';

function renderInbox() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/']}>
          <Routes>
            <Route path="/" element={<InboxPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe('web-analista: InboxPage', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('muestra la bandeja paginada y consulta la Tabla Abierta al buscar por cédula', async () => {
    const user = userEvent.setup();

    vi.spyOn(ruralidadApi, 'getFormBySlug').mockResolvedValue({
      id: 'form-1',
      slug: 'solicitud-ruralidad',
      title: 'Solicitud de Constancia de Ruralidad',
      folderId: 'folder-1',
      allowedResolutionStates: ['VALID', 'INVALID'],
      linkedTable: { id: 'tbl-1', shortCode: 'YA1Dnd6z8o', tableName: 'Respuestas' },
      createdAt: '2026-11-26T00:00:00.000Z',
    });

    vi.spyOn(ruralidadApi, 'listEntries').mockResolvedValue({
      total: 1,
      page: 1,
      limit: 25,
      totalPages: 1,
      entries: [
        {
          id: 'entry-1',
          status: 'NEW',
          createdAt: '2026-11-26T10:00:00.000Z',
          entryPayload: {
            nombres_apellidos: 'María Rodríguez',
            cedula: 'V-19876543',
            correo: 'maria@correo.com',
            entidad_federal: 'Miranda',
            telefono: '0414-1234567',
            direccion: 'Los Teques',
            periodos: [
              {
                anio_inicio: 2018,
                anio_culminacion: 2024,
                estado: 'Miranda',
                municipio: 'Guaicaipuro',
                parroquia: 'Los Teques',
                centro_poblado: 'San Pedro',
                institucion_educativa: 'U.E. Rural',
              },
            ],
          },
        },
      ],
    });

    const searchSpy = vi.spyOn(ruralidadApi, 'searchEntriesInOpenTable').mockResolvedValue([
      {
        id: 'entry-old',
        status: 'VALID',
        createdAt: '2026-05-12T10:00:00.000Z',
        entryPayload: {
          nombres_apellidos: 'Carlos Histórico',
          cedula: 'V-24087712',
          correo: 'carlos@correo.com',
          entidad_federal: 'Distrito Capital',
          telefono: '0412-9876543',
          direccion: 'Caracas',
          periodos: [],
        },
        resolutionPayload: {
          numero_oficio: '01-0000004',
          observaciones: '',
          periodos: [],
        },
      },
    ]);

    renderInbox();

    await waitFor(() => {
      expect(screen.getByText('María Rodríguez')).toBeInTheDocument();
    });
    expect(screen.getByText('V-19876543')).toBeInTheDocument();

    const searchInput = screen.getByLabelText(/Buscar por cédula/i);
    await user.type(searchInput, '24087712');

    await waitFor(() => {
      expect(searchSpy).toHaveBeenCalledWith('YA1Dnd6z8o', {
        search: '24087712',
        status: 'NEW',
        month: undefined,
      });
    });

    expect(await screen.findByText('Carlos Histórico')).toBeInTheDocument();
    expect(screen.getByText('01-0000004')).toBeInTheDocument();
  });
});
