import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDefaultGerenciasCatalog,
  mergeGerenciasCatalog,
  type RuralidadFormEntry,
} from '@ruralidad/shared';
import { ToastProvider } from '../src/context/ToastContext';
import { GerenciasConfigModal } from '../src/features/pdf/GerenciasConfigModal';
import { OficioPdfModal } from '../src/features/pdf/OficioPdfModal';
import * as oficioPdfClient from '../src/pdf/oficioPdfClient';
import { getAnalystInitialsForUser } from '../src/services/analystInitialsStorage';
import { gerenciasService } from '../src/services/gerenciasService';
import { clearBrowserStorageAndCaches } from './testStorageUtils';

let mockAuthUser: { id: string; username: string; role: 'ADMIN' | 'MANAGER' | 'COLLABORATOR' } = {
  id: 'u-1',
  username: 'sofia.gomez',
  role: 'MANAGER',
};

vi.mock('../src/context/AuthContext', () => ({
  useAuth: () => ({
    user: mockAuthUser,
    checking: false,
    login: vi.fn(),
    logout: vi.fn(),
  }),
  useOptionalAuth: () => ({
    user: mockAuthUser,
    checking: false,
    login: vi.fn(),
    logout: vi.fn(),
  }),
}));

const SAMPLE_VALID_ENTRY: RuralidadFormEntry = {
  id: 'entry-101',
  status: 'VALID',
  createdAt: '2026-11-20T14:00:00.000Z',
  resolvedAt: '2026-11-28T15:00:00.000Z',
  entryPayload: {
    nombres_apellidos: 'MARTHA JUVENAL BURGUILOS DIAZ',
    cedula: 'V-14224143',
    correo: 'martha@example.com',
    entidad_federal: 'Miranda',
    telefono: '0414-0000000',
    direccion: 'Los Teques',
    periodos: [
      {
        anio_inicio: 2015,
        anio_culminacion: 2018,
        estado: 'Miranda',
        municipio: 'Pedro Gual',
        parroquia: 'Machurucuto',
        centro_poblado: 'Machurucuto',
        institucion_educativa: 'U.E. Machurucuto',
      },
    ],
  },
  resolutionPayload: {
    numero_oficio: '15-0039640',
    observaciones: '',
    periodos: [{ es_rural: true, poblacion: 845, censo: '2011' }],
  },
  mergedPayload: {
    nombres_apellidos: 'MARTHA JUVENAL BURGUILOS DIAZ',
    cedula: 'V-14224143',
    correo: 'martha@example.com',
    entidad_federal: 'Miranda',
    telefono: '0414-0000000',
    direccion: 'Los Teques',
    periodos: [
      {
        anio_inicio: 2015,
        anio_culminacion: 2018,
        estado: 'Miranda',
        municipio: 'Pedro Gual',
        parroquia: 'Machurucuto',
        centro_poblado: 'Machurucuto',
        institucion_educativa: 'U.E. Machurucuto',
        es_rural: true,
        poblacion: 845,
        censo: '2011',
      },
    ],
  },
};

function catalogWithLara() {
  return mergeGerenciasCatalog([
    {
      codigo_entidad: '13',
      entidad: 'Lara',
      ciudad: 'Barquisimeto',
      firmante_nombre: 'María González',
      firmante_iniciales: 'MG',
      firmante_cargo: 'Gerente Estadal Lara',
      pie_pagina: 'Av. Vargas, Barquisimeto\n(0251) 555-0100',
    },
  ]);
}

function renderWithProviders(ui: React.ReactElement) {
  const qc = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={qc}>
      <ToastProvider>{ui}</ToastProvider>
    </QueryClientProvider>
  );
}

describe('OficioPdfModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearBrowserStorageAndCaches();
    mockAuthUser = { id: 'u-1', username: 'sofia.gomez', role: 'MANAGER' };
  });

  afterEach(() => {
    cleanup();
  });

  it('autoselecciona entidad desde numero_oficio, pasa el payload resuelto al motor PDF y libera Blob URL', async () => {
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-oficio-1');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    vi.spyOn(gerenciasService, 'loadCatalog').mockResolvedValue({
      tableId: 'tbl-1',
      shortCode: 'Ger123',
      tableName: 'gerencias-oficio.json',
      isPersisted: true,
      records: createDefaultGerenciasCatalog(),
    });
    const pdfSpy = vi
      .spyOn(oficioPdfClient, 'generateOficioPdfBlobLazy')
      .mockResolvedValue(new Blob(['%PDF-1.3'], { type: 'application/pdf' }));

    const { unmount } = renderWithProviders(
      <OficioPdfModal
        open={true}
        entry={SAMPLE_VALID_ENTRY}
        folderId="folder-sol-1"
        onClose={() => {}}
      />
    );

    const select = (await screen.findByTestId('pdf-entity-select')) as HTMLSelectElement;
    expect(select.value).toBe('15');
    expect(screen.getByTestId('pdf-fallback-notice')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-ref-code').textContent).toMatch(/^AS\/sg \d{8}$/);

    const initialsInput = screen.getByTestId('pdf-analyst-initials') as HTMLInputElement;
    fireEvent.change(initialsInput, { target: { value: 'kl' } });
    expect(screen.getByTestId('pdf-ref-code').textContent).toMatch(/^AS\/kl \d{8}$/);
    expect(getAnalystInitialsForUser('sofia.gomez')).toBe('kl');

    await waitFor(() => {
      const iframe = screen.getByTestId('pdf-preview-iframe') as HTMLIFrameElement;
      expect(iframe.src).toBe('blob:mock-oficio-1');
    });

    expect(pdfSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        numeroOficio: '15-0039640',
        ciudad: 'Caracas',
        solicitanteNombre: 'MARTHA JUVENAL BURGUILOS DIAZ',
        firmanteNombre: 'Arold Santana',
        codigoReferencia: expect.stringMatching(/^AS\/kl \d{8}$/),
      })
    );
    expect(createUrlSpy).toHaveBeenCalled();

    unmount();
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:mock-oficio-1');
  });

  it('al cambiar a una entidad configurada (13 Lara) quita el aviso de respaldo y regenera el PDF con sus datos', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-lara');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    vi.spyOn(gerenciasService, 'loadCatalog').mockResolvedValue({
      tableId: 'tbl-1',
      shortCode: 'Ger123',
      tableName: 'gerencias-oficio.json',
      isPersisted: true,
      records: catalogWithLara(),
    });
    const pdfSpy = vi
      .spyOn(oficioPdfClient, 'generateOficioPdfBlobLazy')
      .mockResolvedValue(new Blob(['%PDF-1.3'], { type: 'application/pdf' }));

    renderWithProviders(
      <OficioPdfModal
        open={true}
        entry={SAMPLE_VALID_ENTRY}
        folderId="folder-sol-1"
        onClose={() => {}}
      />
    );

    const select = (await screen.findByTestId('pdf-entity-select')) as HTMLSelectElement;
    expect(screen.getByTestId('pdf-fallback-notice')).toBeInTheDocument();

    fireEvent.change(select, { target: { value: '13' } });

    expect(screen.queryByTestId('pdf-fallback-notice')).not.toBeInTheDocument();
    expect(screen.getByTestId('pdf-ref-code').textContent).toMatch(/^MG\/sg \d{8}$/);

    await waitFor(() => {
      expect(pdfSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          ciudad: 'Barquisimeto',
          firmanteNombre: 'María González',
          firmanteCargo: 'Gerente Estadal Lara',
          piePagina: 'Av. Vargas, Barquisimeto\n(0251) 555-0100',
          codigoReferencia: expect.stringMatching(/^MG\/sg \d{8}$/),
        })
      );
    });
  });

  it('muestra error si falla la generación del PDF y se recupera al pulsar Reintentar vista previa', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-recovered');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    vi.spyOn(gerenciasService, 'loadCatalog').mockResolvedValue({
      tableId: 'tbl-1',
      shortCode: 'Ger123',
      tableName: 'gerencias-oficio.json',
      isPersisted: true,
      records: createDefaultGerenciasCatalog(),
    });
    vi.spyOn(oficioPdfClient, 'generateOficioPdfBlobLazy')
      .mockRejectedValueOnce(new Error('Fallo temporal de jsPDF'))
      .mockResolvedValueOnce(new Blob(['%PDF-1.3'], { type: 'application/pdf' }));

    renderWithProviders(
      <OficioPdfModal
        open={true}
        entry={SAMPLE_VALID_ENTRY}
        folderId="folder-sol-1"
        onClose={() => {}}
      />
    );

    expect(await screen.findByText('Fallo temporal de jsPDF')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Reintentar vista previa/i }));

    await waitFor(() => {
      const iframe = screen.getByTestId('pdf-preview-iframe') as HTMLIFrameElement;
      expect(iframe.src).toBe('blob:mock-recovered');
    });
  });

  it('en solicitudes mixtas permite alternar a No Rural e ingresar datos temporales para su tabla', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-mixed');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

    vi.spyOn(gerenciasService, 'loadCatalog').mockResolvedValue({
      tableId: 'tbl-1',
      shortCode: 'Ger123',
      tableName: 'gerencias-oficio.json',
      isPersisted: true,
      records: createDefaultGerenciasCatalog(),
    });
    const pdfSpy = vi
      .spyOn(oficioPdfClient, 'generateOficioPdfBlobLazy')
      .mockResolvedValue(new Blob(['%PDF-1.3'], { type: 'application/pdf' }));

    const mixedEntry: RuralidadFormEntry = {
      ...SAMPLE_VALID_ENTRY,
      id: 'entry-mixed',
      mergedPayload: {
        ...SAMPLE_VALID_ENTRY.entryPayload,
        periodos: [
          {
            ...SAMPLE_VALID_ENTRY.entryPayload.periodos[0],
            centro_poblado: 'Machurucuto',
            es_rural: true,
            poblacion: 845,
            censo: '2011',
          },
          {
            ...SAMPLE_VALID_ENTRY.entryPayload.periodos[0],
            centro_poblado: 'San José de Río Chico',
            es_rural: false,
            poblacion: 3120,
            censo: '2011',
          },
        ],
      },
    };

    renderWithProviders(
      <OficioPdfModal
        open={true}
        entry={mixedEntry}
        folderId="folder-sol-1"
        onClose={() => {}}
      />
    );

    // En la pestaña Rural por defecto, solo pasan los períodos rurales al motor PDF
    await waitFor(() => {
      expect(pdfSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          docType: 'RURAL',
          periodos: [expect.objectContaining({ centro_poblado: 'Machurucuto', es_rural: true })],
        })
      );
    });

    const noRuralTab = screen.getByTestId('pdf-doctype-tab-NO_RURAL');
    expect(noRuralTab).not.toHaveTextContent(/Próximamente/i);
    fireEvent.click(noRuralTab);

    expect(await screen.findByTestId('pdf-no-rural-population-inputs')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-modal-download-btn')).toBeDisabled();

    for (let index = 0; index < 3; index++) {
      fireEvent.change(screen.getByTestId(`pdf-no-rural-men-${index}`), {
        target: { value: String(index + 1) },
      });
      fireEvent.change(screen.getByTestId(`pdf-no-rural-women-${index}`), {
        target: { value: String(index + 2) },
      });
    }

    expect(screen.getByTestId('pdf-no-rural-total-0')).toHaveTextContent('3');
    await waitFor(() => {
      expect(pdfSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          docType: 'NO_RURAL',
          periodos: [expect.objectContaining({ centro_poblado: 'San José de Río Chico' })],
          noRuralPopulationRows: expect.arrayContaining([
            expect.objectContaining({ hombres: 1, mujeres: 2 }),
          ]),
        })
      );
      expect(screen.getByTestId('pdf-preview-iframe')).toBeInTheDocument();
    });
  });

  it('en solicitudes 100% No Rural exige datos temporales antes de generar el PDF', async () => {
    vi.spyOn(gerenciasService, 'loadCatalog').mockResolvedValue({
      tableId: 'tbl-1',
      shortCode: 'Ger123',
      tableName: 'gerencias-oficio.json',
      isPersisted: true,
      records: createDefaultGerenciasCatalog(),
    });
    const pdfSpy = vi.spyOn(oficioPdfClient, 'generateOficioPdfBlobLazy');

    const onlyNoRuralEntry: RuralidadFormEntry = {
      ...SAMPLE_VALID_ENTRY,
      id: 'entry-urban-only',
      mergedPayload: {
        ...SAMPLE_VALID_ENTRY.entryPayload,
        periodos: [
          {
            ...SAMPLE_VALID_ENTRY.entryPayload.periodos[0],
            centro_poblado: 'Los Teques',
            es_rural: false,
            poblacion: 250000,
            censo: '2011',
          },
        ],
      },
    };

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const renderModal = (open: boolean) => (
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <OficioPdfModal
            open={open}
            entry={onlyNoRuralEntry}
            folderId="folder-sol-1"
            onClose={() => {}}
          />
        </ToastProvider>
      </QueryClientProvider>
    );
    const { rerender } = render(renderModal(true));

    expect(await screen.findByTestId('pdf-no-rural-population-inputs')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-modal-download-btn')).toBeDisabled();
    expect(pdfSpy).not.toHaveBeenCalled();

    fireEvent.change(screen.getByTestId('pdf-no-rural-men-0'), {
      target: { value: '5' },
    });
    fireEvent.change(screen.getByTestId('pdf-no-rural-women-0'), {
      target: { value: '6' },
    });
    expect(screen.getByTestId('pdf-no-rural-total-0')).toHaveTextContent('11');

    rerender(renderModal(false));
    rerender(renderModal(true));
    await waitFor(() => {
      expect(screen.getByTestId('pdf-no-rural-men-0')).toHaveValue(null);
      expect(screen.getByTestId('pdf-no-rural-women-0')).toHaveValue(null);
    });
    expect(pdfSpy).not.toHaveBeenCalled();
  });
});

describe('GerenciasConfigModal', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    clearBrowserStorageAndCaches();
    mockAuthUser = { id: 'u-1', username: 'sofia.gomez', role: 'MANAGER' };
  });

  afterEach(() => {
    cleanup();
  });

  it('permite a MANAGER editar una entidad, sugerir iniciales al perder foco y guardar en el backend', async () => {
    vi.spyOn(gerenciasService, 'loadCatalog').mockResolvedValue({
      tableId: 'tbl-ger-1',
      shortCode: 'Ger123',
      tableName: 'gerencias-oficio.json',
      isPersisted: true,
      records: createDefaultGerenciasCatalog(),
    });
    const saveSpy = vi.spyOn(gerenciasService, 'saveCatalog').mockImplementation(async (params) => ({
      tableId: params.tableId ?? 'tbl-ger-1',
      shortCode: 'Ger123',
      tableName: 'gerencias-oficio.json',
      isPersisted: true,
      records: [...params.records],
    }));

    renderWithProviders(
      <GerenciasConfigModal open={true} folderId="folder-sol-1" onClose={() => {}} />
    );

    fireEvent.click(await screen.findByTestId('gerencia-item-13'));

    const nombreInput = screen.getByTestId('gerencia-firmante-nombre') as HTMLInputElement;
    fireEvent.change(nombreInput, { target: { value: 'María Rodríguez' } });
    fireEvent.blur(nombreInput);

    expect((screen.getByTestId('gerencia-firmante-iniciales') as HTMLInputElement).value).toBe('MR');

    fireEvent.change(screen.getByTestId('gerencia-firmante-cargo'), {
      target: { value: 'Gerente Estadal Lara' },
    });

    fireEvent.click(screen.getByTestId('gerencias-save-btn'));

    await waitFor(() => {
      expect(saveSpy).toHaveBeenCalledTimes(1);
    });
    const savedLara = saveSpy.mock.calls[0][0].records.find((r) => r.codigo_entidad === '13');
    expect(savedLara?.firmante_nombre).toBe('María Rodríguez');
    expect(savedLara?.firmante_iniciales).toBe('MR');
    expect(savedLara?.firmante_cargo).toBe('Gerente Estadal Lara');
  });

  it('bloquea el guardado si Sede Central (01) queda sin firmante obligatorio', async () => {
    vi.spyOn(gerenciasService, 'loadCatalog').mockResolvedValue({
      tableId: 'tbl-ger-1',
      shortCode: 'Ger123',
      tableName: 'gerencias-oficio.json',
      isPersisted: true,
      records: createDefaultGerenciasCatalog(),
    });
    const saveSpy = vi.spyOn(gerenciasService, 'saveCatalog');

    renderWithProviders(
      <GerenciasConfigModal open={true} folderId="folder-sol-1" onClose={() => {}} />
    );

    const nombreInput = await screen.findByTestId('gerencia-firmante-nombre');
    fireEvent.change(nombreInput, { target: { value: '' } });
    fireEvent.click(screen.getByTestId('gerencias-save-btn'));

    expect(await screen.findByRole('alert')).toHaveTextContent(/Sede Central \(01/i);
    expect(saveSpy).not.toHaveBeenCalled();
  });

  it('permite limpiar una entidad configurada con el botón Usar respaldo 01', async () => {
    vi.spyOn(gerenciasService, 'loadCatalog').mockResolvedValue({
      tableId: 'tbl-ger-1',
      shortCode: 'Ger123',
      tableName: 'gerencias-oficio.json',
      isPersisted: true,
      records: catalogWithLara(),
    });
    const saveSpy = vi.spyOn(gerenciasService, 'saveCatalog').mockImplementation(async (params) => ({
      tableId: params.tableId ?? 'tbl-ger-1',
      shortCode: 'Ger123',
      tableName: 'gerencias-oficio.json',
      isPersisted: true,
      records: [...params.records],
    }));

    renderWithProviders(
      <GerenciasConfigModal
        open={true}
        folderId="folder-sol-1"
        initialCode="13"
        onClose={() => {}}
      />
    );

    await waitFor(() => {
      expect((screen.getByTestId('gerencia-firmante-nombre') as HTMLInputElement).value).toBe(
        'María González'
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /Usar respaldo 01/i }));
    expect((screen.getByTestId('gerencia-firmante-nombre') as HTMLInputElement).value).toBe('');

    fireEvent.click(screen.getByTestId('gerencias-save-btn'));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    const clearedLara = saveSpy.mock.calls[0][0].records.find((r) => r.codigo_entidad === '13');
    expect(clearedLara?.firmante_nombre).toBe('');
    expect(clearedLara?.firmante_cargo).toBe('');
  });

  it('muestra modo lectura para COLLABORATOR y oculta el botón Guardar', async () => {
    mockAuthUser = { id: 'u-2', username: 'analista.n1', role: 'COLLABORATOR' };
    vi.spyOn(gerenciasService, 'loadCatalog').mockResolvedValue({
      tableId: 'tbl-ger-1',
      shortCode: 'Ger123',
      tableName: 'gerencias-oficio.json',
      isPersisted: true,
      records: createDefaultGerenciasCatalog(),
    });

    renderWithProviders(
      <GerenciasConfigModal open={true} folderId="folder-sol-1" onClose={() => {}} />
    );

    expect(await screen.findByTestId('gerencias-readonly-notice')).toBeInTheDocument();
    expect(screen.getByTestId('gerencia-firmante-nombre')).toBeDisabled();
    expect(screen.queryByTestId('gerencias-save-btn')).not.toBeInTheDocument();
  });
});
