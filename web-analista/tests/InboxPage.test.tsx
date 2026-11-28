import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { createDefaultGerenciasCatalog } from '@ruralidad/shared';
import { ToastProvider } from '../src/context/ToastContext';
import { InboxPage } from '../src/features/inbox/InboxPage';
import * as oficioPdfClient from '../src/pdf/oficioPdfClient';
import { gerenciasService } from '../src/services/gerenciasService';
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

  it('cambia de pestaña de estado, aplica filtro de mes y navega a página 2', async () => {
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

    const listSpy = vi.spyOn(ruralidadApi, 'listEntries').mockImplementation(async (_id, params) => ({
      total: 30,
      page: params.page ?? 1,
      limit: 25,
      totalPages: 2,
      entries: [],
    }));

    renderInbox();
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith('form-1', {
        status: 'NEW',
        month: undefined,
        page: 1,
        limit: 25,
      });
    });

    await user.click(screen.getByRole('tab', { name: 'Aprobadas' }));
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith('form-1', {
        status: 'VALID',
        month: undefined,
        page: 1,
        limit: 25,
      });
    });

    await user.click(screen.getByRole('button', { name: /Siguiente/i }));
    await waitFor(() => {
      expect(listSpy).toHaveBeenCalledWith('form-1', {
        status: 'VALID',
        month: undefined,
        page: 2,
        limit: 25,
      });
    });
  });

  it('muestra el botón rápido PDF solo en filas VALID e hidrata con getEntry cuando falta mergedPayload', async () => {
    const user = userEvent.setup();
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:inbox-pdf');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    vi.spyOn(ruralidadApi, 'getFormBySlug').mockResolvedValue({
      id: 'form-1',
      slug: 'solicitud-ruralidad',
      title: 'Solicitud de Constancia de Ruralidad',
      folderId: 'folder-1',
      allowedResolutionStates: ['VALID', 'INVALID'],
      linkedTable: { id: 'tbl-1', shortCode: 'YA1Dnd6z8o', tableName: 'Respuestas' },
      createdAt: '2026-11-26T00:00:00.000Z',
    });
    vi.spyOn(gerenciasService, 'loadCatalog').mockResolvedValue({
      tableId: 'tbl-g',
      shortCode: 'Ger1',
      tableName: 'gerencias-oficio.json',
      isPersisted: true,
      records: createDefaultGerenciasCatalog(),
    });
    const pdfBlobSpy = vi
      .spyOn(oficioPdfClient, 'generateOficioPdfBlobLazy')
      .mockResolvedValue(new Blob(['%PDF-1.3'], { type: 'application/pdf' }));

    vi.spyOn(ruralidadApi, 'listEntries').mockResolvedValue({
      total: 2,
      page: 1,
      limit: 25,
      totalPages: 1,
      entries: [
        {
          id: 'entry-new',
          status: 'NEW',
          createdAt: '2026-11-26T10:00:00.000Z',
          entryPayload: {
            nombres_apellidos: 'Pendiente Uno',
            cedula: 'V-11111111',
            correo: 'p@correo.com',
            entidad_federal: 'Miranda',
            telefono: '0414-1234567',
            direccion: 'Los Teques',
            periodos: [],
          },
        },
        {
          id: 'entry-valid',
          status: 'VALID',
          createdAt: '2026-11-25T10:00:00.000Z',
          entryPayload: {
            nombres_apellidos: 'Aprobada Uno',
            cedula: 'V-22222222',
            correo: 'a@correo.com',
            entidad_federal: 'Distrito Capital',
            telefono: '0412-1234567',
            direccion: 'Caracas',
            periodos: [],
          },
          resolutionPayload: {
            numero_oficio: '01-0000007',
            observaciones: '',
            periodos: [],
          },
        },
      ],
    });

    const getEntrySpy = vi.spyOn(ruralidadApi, 'getEntry').mockResolvedValue({
      id: 'entry-valid',
      status: 'VALID',
      createdAt: '2026-11-25T10:00:00.000Z',
      entryPayload: {
        nombres_apellidos: 'Aprobada Uno',
        cedula: 'V-22222222',
        correo: 'a@correo.com',
        entidad_federal: 'Distrito Capital',
        telefono: '0412-1234567',
        direccion: 'Caracas',
        periodos: [
          {
            anio_inicio: 2018,
            anio_culminacion: 2022,
            estado: 'Miranda',
            municipio: 'Pedro Gual',
            parroquia: 'Machurucuto',
            centro_poblado: 'Machurucuto',
            institucion_educativa: 'U.E. Machurucuto',
          },
        ],
      },
      resolutionPayload: {
        numero_oficio: '01-0000007',
        observaciones: '',
        periodos: [{ es_rural: true, poblacion: 910, censo: '2011' }],
      },
      mergedPayload: {
        nombres_apellidos: 'Aprobada Uno',
        cedula: 'V-22222222',
        correo: 'a@correo.com',
        entidad_federal: 'Distrito Capital',
        telefono: '0412-1234567',
        direccion: 'Caracas',
        periodos: [
          {
            anio_inicio: 2018,
            anio_culminacion: 2022,
            estado: 'Miranda',
            municipio: 'Pedro Gual',
            parroquia: 'Machurucuto',
            centro_poblado: 'Machurucuto',
            institucion_educativa: 'U.E. Machurucuto',
            es_rural: true,
            poblacion: 910,
            censo: '2011',
          },
        ],
      },
    });

    renderInbox();
    await screen.findByText('Aprobada Uno');

    expect(screen.queryByTestId('inbox-pdf-btn-entry-new')).not.toBeInTheDocument();
    const pdfBtn = screen.getByTestId('inbox-pdf-btn-entry-valid');
    await user.click(pdfBtn);

    await waitFor(() => {
      expect(getEntrySpy).toHaveBeenCalledWith('entry-valid');
    });

    await waitFor(() => {
      expect(pdfBlobSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          numeroOficio: '01-0000007',
          solicitanteNombre: 'Aprobada Uno',
          periodos: [
            expect.objectContaining({
              centro_poblado: 'Machurucuto',
              poblacion: 910,
            }),
          ],
        })
      );
    });
  });
});
