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
import { gerenciasService } from '../src/services/gerenciasService';
import { clearBrowserStorageAndCaches } from './testStorageUtils';

let mockAuthUser: {
  id: string;
  username: string;
  role: 'ADMIN' | 'MANAGER' | 'COLLABORATOR';
  profile?: Record<string, unknown> | null;
} = {
  id: 'u-1',
  username: 'sofia.gomez',
  role: 'MANAGER',
  profile: null,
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
    mockAuthUser = { id: 'u-1', username: 'sofia.gomez', role: 'MANAGER', profile: null };
  });

  afterEach(() => {
    cleanup();
  });

  it('oculta los controles editables de gerencia/iniciales y genera el PDF usando automáticamente el perfil del analista', async () => {
    const createUrlSpy = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-oficio-1');
    const revokeUrlSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});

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

    const entryResolvedBySofia: RuralidadFormEntry = {
      ...SAMPLE_VALID_ENTRY,
      resolvedBy: {
        id: 'u-1',
        username: 'sofia.gomez',
        profile: {
          fullName: 'Sofía Gómez',
          initials: 'sg',
          entityCode: '13',
          registeredAt: '2026-12-01T10:00:00.000Z',
        },
      },
    };

    const { unmount } = renderWithProviders(
      <OficioPdfModal
        open={true}
        entry={entryResolvedBySofia}
        folderId="folder-sol-1"
        onClose={() => {}}
      />
    );

    // No deben existir los controles editables tachados en rojo
    expect(screen.queryByTestId('pdf-entity-select')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pdf-analyst-initials')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pdf-ref-code')).not.toBeInTheDocument();
    expect(screen.queryByTestId('pdf-fallback-notice')).not.toBeInTheDocument();

    await waitFor(() => {
      const iframe = screen.getByTestId('pdf-preview-iframe') as HTMLIFrameElement;
      expect(iframe.src).toBe('blob:mock-oficio-1');
    });

    expect(pdfSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        numeroOficio: '15-0039640',
        ciudad: 'Barquisimeto',
        solicitanteNombre: 'MARTHA JUVENAL BURGUILOS DIAZ',
        firmanteNombre: 'María González',
        firmanteCargo: 'Gerente Estadal Lara',
        codigoReferencia: expect.stringMatching(/^MG\/sg \d{8}$/),
      })
    );
    expect(createUrlSpy).toHaveBeenCalled();

    unmount();
    expect(revokeUrlSpy).toHaveBeenCalledWith('blob:mock-oficio-1');
  });

  it('usa respaldo automático a Sede Central (01) si la entidad del analista no tiene firmante propio', async () => {
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock-central');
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

    renderWithProviders(
      <OficioPdfModal
        open={true}
        entry={SAMPLE_VALID_ENTRY}
        folderId="folder-sol-1"
        onClose={() => {}}
      />
    );

    await waitFor(() => {
      expect(pdfSpy).toHaveBeenLastCalledWith(
        expect.objectContaining({
          ciudad: 'Caracas',
          firmanteNombre: 'Arold Santana',
          codigoReferencia: expect.stringMatching(/^AS\/sg \d{8}$/),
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

  it('en solicitudes mixtas abre en modo dual (Ambos), muestra ambos PDFs en paralelo sin regenerar Rural al editar población y permite descargar ambos', async () => {
    let urlSeq = 0;
    vi.spyOn(URL, 'createObjectURL').mockImplementation(() => `blob:mock-mixed-${++urlSeq}`);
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
    const downloadBlobSpy = vi
      .spyOn(oficioPdfClient, 'triggerPdfBlobDownload')
      .mockImplementation((_blob, filename) => filename);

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

    // En solicitud mixta abre en modo dual (Ambos) por defecto
    expect(await screen.findByTestId('pdf-doctype-tab-BOTH')).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('pdf-pane-RURAL')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-pane-NO_RURAL')).toBeInTheDocument();
    expect(screen.getByTestId('pdf-no-rural-population-inputs')).toBeInTheDocument();
    // El PDF Rural ya se genera de inmediato mientras No Rural espera datos de población
    await waitFor(() => {
      expect(screen.getByTestId('pdf-preview-iframe-RURAL')).toBeInTheDocument();
      expect(screen.getByTestId('pdf-download-btn-RURAL')).toBeEnabled();
    });
    expect(screen.getByTestId('pdf-download-btn-NO_RURAL')).toBeDisabled();
    expect(screen.getByTestId('pdf-modal-download-btn')).toBeDisabled();
    expect(pdfSpy).toHaveBeenCalledTimes(1);
    expect(pdfSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        docType: 'RURAL',
        periodos: [expect.objectContaining({ centro_poblado: 'Machurucuto', es_rural: true })],
      })
    );

    // Completar datos de población urbana genera el PDF No Rural sin regenerar el Rural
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
      expect(screen.getByTestId('pdf-preview-iframe-NO_RURAL')).toBeInTheDocument();
      expect(screen.getByTestId('pdf-preview-iframe-RURAL')).toBeInTheDocument();
    });

    // Solo 2 generaciones totales (1 Rural + 1 No Rural): editar población no regeneró Rural
    expect(pdfSpy).toHaveBeenCalledTimes(2);
    expect(pdfSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        docType: 'NO_RURAL',
        periodos: [expect.objectContaining({ centro_poblado: 'San José de Río Chico' })],
        noRuralPopulationRows: expect.arrayContaining([
          expect.objectContaining({ hombres: 1, mujeres: 2 }),
        ]),
      })
    );

    // Botón principal habilitado para descargar ambos PDFs reutilizando los Blobs
    const downloadBothBtn = screen.getByTestId('pdf-modal-download-btn');
    expect(downloadBothBtn).toBeEnabled();
    expect(downloadBothBtn).toHaveTextContent(/Descargar ambos PDFs/i);
    fireEvent.click(downloadBothBtn);

    await waitFor(() => {
      expect(downloadBlobSpy).toHaveBeenCalledTimes(2);
    });

    // Permite cambiar a vista individual Solo No Rural
    fireEvent.click(screen.getByTestId('pdf-doctype-tab-NO_RURAL'));
    expect(screen.queryByTestId('pdf-pane-RURAL')).not.toBeInTheDocument();
    expect(screen.getByTestId('pdf-pane-NO_RURAL')).toBeInTheDocument();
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
