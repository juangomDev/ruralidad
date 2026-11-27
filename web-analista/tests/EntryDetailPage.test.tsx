import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { ToastProvider } from '../src/context/ToastContext';
import { EntryDetailPage } from '../src/features/detail/EntryDetailPage';
import { ruralidadApi } from '../src/services/ruralidadApi';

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

  it('aprueba una solicitud generando el correlativo secuencial de Miranda (15-0000002)', async () => {
    const user = userEvent.setup();
    vi.spyOn(ruralidadApi, 'fetchValidOficios').mockResolvedValue([
      { entryId: 'prev-1', numero_oficio: '15-0000001' },
    ]);

    const resolveSpy = vi.spyOn(ruralidadApi, 'resolveEntry').mockResolvedValue({
      ...SAMPLE_ENTRY,
      status: 'VALID',
      resolvedAt: '2026-11-26T12:00:00.000Z',
      resolvedBy: { id: 'u1', username: 'Arold' },
      resolutionPayload: {
        numero_oficio: '15-0000002',
        observaciones: '',
        periodos: [{ es_rural: true, poblacion: 850, censo: '2011' }],
      },
      mergedPayload: {
        ...SAMPLE_ENTRY.entryPayload,
        numero_oficio: '15-0000002',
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
      expect(screen.getByDisplayValue('15-0000002')).toBeInTheDocument();
    });

    await user.click(screen.getByRole('button', { name: /Sellar y Aprobar/i }));

    await waitFor(() => {
      expect(resolveSpy).toHaveBeenCalledWith('entry-abc', {
        status: 'VALID',
        resolutionPayload: {
          numero_oficio: '15-0000002',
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
});
