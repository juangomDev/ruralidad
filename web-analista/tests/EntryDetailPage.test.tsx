import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ToastProvider } from '../src/context/ToastContext';
import { EntryDetailPage } from '../src/features/detail/EntryDetailPage';
import * as oficioPdfClient from '../src/pdf/oficioPdfClient';
import { ApiError } from '../src/services/apiClient';
import { gerenciasService } from '../src/services/gerenciasService';
import { ruralidadApi } from '../src/services/ruralidadApi';
import { createDefaultGerenciasCatalog } from '@ruralidad/shared';

const SAMPLE_ENTRY = {
  id: 'entry-abc',
  status: 'NEW' as const,
  createdAt: '2026-11-26T10:00:00.000Z',
  entryPayload: {
    nombres_apellidos: 'Kelvis Croquer',
    cedula: 'V-24087712',
    correo: 'kelvis@correo.com',
    entidad_federal: 'Distrito Capital',
    telefono: '0412-1234567',
    direccion: 'Caracas - Caricuao',
    periodos: [
      {
        anio_inicio: 2016,
        anio_culminacion: 2026,
        estado: 'Miranda',
        municipio: 'Pedro Gual',
        parroquia: 'Machurucuto',
        centro_poblado: 'Machurucuto',
        institucion_educativa: 'Escuela Básica Rural',
      },
    ],
  },
};

function renderDetail() {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <MemoryRouter initialEntries={['/solicitudes/entry-abc']}>
          <Routes>
            <Route path="/solicitudes/:entryId" element={<EntryDetailPage />} />
          </Routes>
        </MemoryRouter>
      </ToastProvider>
    </QueryClientProvider>
  );
}

describe('web-analista: EntryDetailPage (Write-Once)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(ruralidadApi, 'getFormBySlug').mockResolvedValue({
      id: 'form-1',
      slug: 'solicitud-ruralidad',
      title: 'Solicitud de Constancia de Ruralidad',
      folderId: 'folder-1',
      allowedResolutionStates: ['VALID', 'INVALID'],
      linkedTable: { id: 'tbl-1', shortCode: 'YA1Dnd6z8o', tableName: 'Respuestas' },
      createdAt: '2026-11-26T00:00:00.000Z',
    });
    vi.spyOn(ruralidadApi, 'getEntry').mockResolvedValue(SAMPLE_ENTRY);
  });

  it('aprueba una solicitud usando la Entidad Federal de residencia (01-0000002) aunque el período sea de otro estado y advierte si se cambia manualmente', async () => {
    const user = userEvent.setup();
    vi.spyOn(ruralidadApi, 'fetchValidOficios').mockResolvedValue([
      { entryId: 'prev-1', numero_oficio: '01-0000001' },
      { entryId: 'prev-2', numero_oficio: '15-0000009' },
    ]);

    const resolveSpy = vi.spyOn(ruralidadApi, 'resolveEntry').mockResolvedValue({
      ...SAMPLE_ENTRY,
      status: 'VALID',
      resolvedAt: '2026-11-26T12:00:00.000Z',
      resolvedBy: { id: 'u1', username: 'Arold' },
      resolutionPayload: {
        numero_oficio: '01-0000002',
        observaciones: '',
        periodos: [{ es_rural: true, poblacion: 850, censo: '2011' }],
      },
      mergedPayload: {
        ...SAMPLE_ENTRY.entryPayload,
        numero_oficio: '01-0000002',
        observaciones: '',
        periodos: [
          {
            ...SAMPLE_ENTRY.entryPayload.periodos[0],
            es_rural: true,
            poblacion: 850,
            censo: '2011',
          },
        ],
      },
    });

    renderDetail();

    await waitFor(() => {
      expect(screen.getByText('Kelvis Croquer')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Sí · Rural/i }));
    await user.type(screen.getByLabelText(/Población período 1/i), '850');
    await user.click(screen.getByRole('button', { name: /Aprobar y asignar oficio/i }));

    await waitFor(() => {
      expect(screen.getByDisplayValue('01-0000002')).toBeInTheDocument();
    });
    expect(screen.queryByTestId('oficio-residence-mismatch-warning')).not.toBeInTheDocument();

    // Si el analista cambia manualmente a Lara (13), aparece advertencia preventiva antes de sellar
    await user.selectOptions(screen.getByLabelText(/Código de Estado INE/i), '13');
    expect(screen.getByDisplayValue('13-0000001')).toBeInTheDocument();
    expect(screen.getByTestId('oficio-residence-mismatch-warning')).toBeInTheDocument();

    // Al volver a Distrito Capital (01), desaparece la advertencia y retoma 01-0000002
    await user.selectOptions(screen.getByLabelText(/Código de Estado INE/i), '01');
    expect(screen.getByDisplayValue('01-0000002')).toBeInTheDocument();
    expect(screen.queryByTestId('oficio-residence-mismatch-warning')).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Sellar y Aprobar/i }));

    await waitFor(() => {
      expect(resolveSpy).toHaveBeenCalledWith('entry-abc', {
        status: 'VALID',
        resolutionPayload: {
          numero_oficio: '01-0000002',
          observaciones: '',
          periodos: [{ es_rural: true, poblacion: 850, censo: '2011' }],
        },
      });
    });

    expect(await screen.findByText(/Registro Sellado/i)).toBeInTheDocument();
  });

  it('exige observaciones al descartar (INVALID) y sella sin número de oficio', async () => {
    const user = userEvent.setup();
    const resolveSpy = vi.spyOn(ruralidadApi, 'resolveEntry').mockResolvedValue({
      ...SAMPLE_ENTRY,
      status: 'INVALID',
      resolvedAt: '2026-11-26T12:00:00.000Z',
      resolvedBy: { id: 'u1', username: 'Arold' },
      resolutionPayload: {
        numero_oficio: null,
        observaciones: 'Centro poblado incorrecto',
        periodos: [],
      },
    });

    renderDetail();

    await waitFor(() => {
      expect(screen.getByText('Kelvis Croquer')).toBeInTheDocument();
    });

    // Intento sin motivo debe bloquear
    await user.click(screen.getByRole('button', { name: /Descartar solicitud/i }));
    expect(screen.getByText(/Indique el motivo del descarte/i)).toBeInTheDocument();

    await user.type(screen.getByLabelText(/Observaciones/i), 'Centro poblado incorrecto');
    await user.click(screen.getByRole('button', { name: /Descartar solicitud/i }));

    expect(await screen.findByText(/Confirmar descarte definitivo/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Confirmar Descarte/i }));

    await waitFor(() => {
      expect(resolveSpy).toHaveBeenCalledWith('entry-abc', {
        status: 'INVALID',
        resolutionPayload: {
          numero_oficio: null,
          observaciones: 'Centro poblado incorrecto',
          periodos: [],
        },
      });
    });
  });

  it('recalcula automáticamente el correlativo si detecta colisión concurrente justo antes de sellar', async () => {
    const user = userEvent.setup();
    vi.spyOn(ruralidadApi, 'fetchValidOficios')
      .mockResolvedValueOnce([{ entryId: 'prev-1', numero_oficio: '01-0000001' }])
      .mockResolvedValueOnce([
        { entryId: 'prev-1', numero_oficio: '01-0000001' },
        { entryId: 'prev-2', numero_oficio: '01-0000002' },
      ]);

    const resolveSpy = vi.spyOn(ruralidadApi, 'resolveEntry').mockResolvedValue({
      ...SAMPLE_ENTRY,
      status: 'VALID',
      resolvedAt: '2026-11-26T12:00:00.000Z',
      resolutionPayload: {
        numero_oficio: '01-0000003',
        observaciones: '',
        periodos: [{ es_rural: true, poblacion: 850, censo: '2011' }],
      },
    });

    renderDetail();
    await screen.findByText('Kelvis Croquer');

    await user.click(screen.getByRole('button', { name: /Sí · Rural/i }));
    await user.type(screen.getByLabelText(/Población período 1/i), '850');
    await user.click(screen.getByRole('button', { name: /Aprobar y asignar oficio/i }));

    await waitFor(() => {
      expect(screen.getByDisplayValue('01-0000002')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Sellar y Aprobar/i }));

    await waitFor(() => {
      expect(resolveSpy).toHaveBeenCalledWith(
        'entry-abc',
        expect.objectContaining({
          status: 'VALID',
          resolutionPayload: expect.objectContaining({ numero_oficio: '01-0000003' }),
        })
      );
    });
  });

  it('sincroniza el selector de estado y alerta cuando el analista edita manualmente el prefijo del N° de Oficio', async () => {
    const user = userEvent.setup();
    vi.spyOn(ruralidadApi, 'fetchValidOficios').mockResolvedValue([]);

    renderDetail();
    await screen.findByText('Kelvis Croquer');

    await user.click(screen.getByRole('button', { name: /Sí · Rural/i }));
    await user.type(screen.getByLabelText(/Población período 1/i), '850');
    await user.click(screen.getByRole('button', { name: /Aprobar y asignar oficio/i }));

    const manualInput = (await screen.findByDisplayValue('01-0000001')) as HTMLInputElement;
    await user.clear(manualInput);
    await user.type(manualInput, '13-0000005');

    const stateSelect = screen.getByLabelText(/Código de Estado INE/i) as HTMLSelectElement;
    expect(stateSelect.value).toBe('13');
    expect(screen.getByTestId('oficio-residence-mismatch-warning')).toBeInTheDocument();
  });

  it('ante conflicto 409 Write-Once cierra el modal, muestra aviso y recarga el registro', async () => {
    const user = userEvent.setup();
    vi.spyOn(ruralidadApi, 'fetchValidOficios').mockResolvedValue([]);
    vi.spyOn(ruralidadApi, 'resolveEntry').mockRejectedValue(
      new ApiError('La solicitud ya fue sellada', 409, 'ALREADY_RESOLVED')
    );

    const getEntrySpy = vi
      .spyOn(ruralidadApi, 'getEntry')
      .mockResolvedValueOnce(SAMPLE_ENTRY)
      .mockResolvedValueOnce({
        ...SAMPLE_ENTRY,
        status: 'VALID',
        resolutionPayload: { numero_oficio: '01-0000001', observaciones: '', periodos: [] },
      });

    renderDetail();
    await screen.findByText('Kelvis Croquer');

    await user.click(screen.getByRole('button', { name: /Sí · Rural/i }));
    await user.type(screen.getByLabelText(/Población período 1/i), '850');
    await user.click(screen.getByRole('button', { name: /Aprobar y asignar oficio/i }));
    await screen.findByDisplayValue('01-0000001');

    await user.click(screen.getByRole('button', { name: /Sellar y Aprobar/i }));

    expect(
      await screen.findByText(/ya fue sellada previamente por otro analista/i)
    ).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(getEntrySpy).toHaveBeenCalledTimes(2);
  });

  it('muestra acciones PDF solo en solicitudes selladas VALID y dispara descarga con la gerencia resuelta', async () => {
    const user = userEvent.setup();
    vi.spyOn(gerenciasService, 'loadCatalog').mockResolvedValue({
      tableId: 'tbl-g',
      shortCode: 'Ger1',
      tableName: 'gerencias-oficio.json',
      isPersisted: true,
      records: createDefaultGerenciasCatalog(),
    });
    const downloadSpy = vi
      .spyOn(oficioPdfClient, 'downloadOficioPdfLazy')
      .mockResolvedValue('Oficio_01-0000009_CI24087712.pdf');

    vi.spyOn(ruralidadApi, 'getEntry').mockResolvedValue({
      ...SAMPLE_ENTRY,
      status: 'VALID',
      resolvedAt: '2026-11-26T12:00:00.000Z',
      resolutionPayload: {
        numero_oficio: '01-0000009',
        observaciones: '',
        periodos: [{ es_rural: true, poblacion: 850, censo: '2011' }],
      },
      mergedPayload: {
        ...SAMPLE_ENTRY.entryPayload,
        numero_oficio: '01-0000009',
        periodos: [
          {
            ...SAMPLE_ENTRY.entryPayload.periodos[0],
            es_rural: true,
            poblacion: 850,
            censo: '2011',
          },
        ],
      },
    });

    const firstRender = renderDetail();
    const downloadBtn = await screen.findByTestId('download-pdf-direct-btn');
    expect(screen.getByTestId('open-pdf-preview-btn')).toBeInTheDocument();

    await user.click(downloadBtn);
    await waitFor(() => {
      expect(downloadSpy).toHaveBeenCalledWith(
        expect.objectContaining({
          numeroOficio: '01-0000009',
          solicitanteNombre: 'Kelvis Croquer',
          firmanteNombre: 'Arold Santana',
        })
      );
    });
    firstRender.unmount();

    // En solicitudes INVALID no deben renderizarse botones PDF
    vi.spyOn(ruralidadApi, 'getEntry').mockResolvedValue({
      ...SAMPLE_ENTRY,
      status: 'INVALID',
      resolvedAt: '2026-11-26T12:00:00.000Z',
      resolutionPayload: { numero_oficio: null, observaciones: 'Descartada', periodos: [] },
    });
    renderDetail();
    await screen.findByText(/Sin oficio \(descartada\)/i);
    expect(screen.queryByTestId('open-pdf-preview-btn')).not.toBeInTheDocument();
    expect(screen.queryByTestId('download-pdf-direct-btn')).not.toBeInTheDocument();
  });

  it('en solicitudes selladas con períodos No Rural muestra el acceso disponible e inicia su modal', async () => {
    const user = userEvent.setup();
    vi.spyOn(gerenciasService, 'loadCatalog').mockResolvedValue({
      tableId: 'tbl-g',
      shortCode: 'Ger1',
      tableName: 'gerencias-oficio.json',
      isPersisted: true,
      records: createDefaultGerenciasCatalog(),
    });

    vi.spyOn(ruralidadApi, 'getEntry').mockResolvedValue({
      ...SAMPLE_ENTRY,
      status: 'VALID',
      resolvedAt: '2026-11-26T12:00:00.000Z',
      resolutionPayload: {
        numero_oficio: '01-0000010',
        observaciones: '',
        periodos: [
          { es_rural: true, poblacion: 850, censo: '2011' },
          { es_rural: false, poblacion: 45000, censo: '2011' },
        ],
      },
      mergedPayload: {
        ...SAMPLE_ENTRY.entryPayload,
        numero_oficio: '01-0000010',
        periodos: [
          {
            ...SAMPLE_ENTRY.entryPayload.periodos[0],
            centro_poblado: 'Machurucuto',
            es_rural: true,
            poblacion: 850,
            censo: '2011',
          },
          {
            ...SAMPLE_ENTRY.entryPayload.periodos[0],
            centro_poblado: 'Guatire',
            es_rural: false,
            poblacion: 45000,
            censo: '2011',
          },
        ],
      },
    });

    renderDetail();
    const bothBtn = await screen.findByTestId('open-pdf-both-btn');
    expect(bothBtn).toHaveTextContent(/Ver ambos oficios/i);
    const noRuralBtn = screen.getByTestId('open-pdf-norural-btn');
    expect(noRuralBtn).toHaveTextContent(/No Rural/i);
    expect(noRuralBtn).not.toHaveTextContent(/Próximamente/i);

    await user.click(noRuralBtn);
    const panel = await screen.findByTestId('pdf-no-rural-population-inputs');
    expect(within(panel).getByLabelText(/Hombres:.*Guatire/)).toBeInTheDocument();
    expect(screen.getByTestId('pdf-modal-download-btn')).toBeDisabled();
  });
});
