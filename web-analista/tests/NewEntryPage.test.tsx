import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router';
import { appEnv } from '../src/config/env';
import { AppShell } from '../src/components/AppShell';
import { AuthProvider } from '../src/context/AuthContext';
import { ThemeProvider } from '../src/context/ThemeContext';
import { ToastProvider } from '../src/context/ToastContext';
import { NewEntryPage } from '../src/features/new-entry/NewEntryPage';
import { ruralidadApi } from '../src/services/ruralidadApi';

function createMockDptFetcher(): typeof fetch {
  return vi.fn(async (input: RequestInfo | URL) => {
    const father = new URL(String(input)).searchParams.get('father');
    if (father === appEnv.dptRootId || father === 'null') {
      return new Response(
        JSON.stringify([{ id: '15', name: 'Miranda', father }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (father === '15') {
      return new Response(
        JSON.stringify([{ id: '1501', name: 'Guaicaipuro', father: '15' }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (father === '1501') {
      return new Response(
        JSON.stringify([{ id: '150101', name: 'Los Teques', father: '1501' }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify([]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as unknown as typeof fetch;
}

describe('web-analista: Banner institucional, menú y formulario presencial', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('muestra la imagen institucional y el menú de navegación en AppShell', () => {
    vi.spyOn(ruralidadApi, 'getFormBySlug').mockRejectedValue(new Error('skip'));
    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });

    render(
      <ThemeProvider initialPreference="light">
        <QueryClientProvider client={qc}>
          <ToastProvider>
            <AuthProvider>
              <MemoryRouter initialEntries={['/']}>
                <AppShell>
                  <div>Contenido</div>
                </AppShell>
              </MemoryRouter>
            </AuthProvider>
          </ToastProvider>
        </QueryClientProvider>
      </ThemeProvider>
    );

    const bannerImg = screen.getByRole('img', {
      name: /Ministerio del Poder Popular de Planificación/i,
    }) as HTMLImageElement;
    expect(bannerImg.src).toBe('http://divulgacion.ine.gob.ve/api/v1/i/BTLfgJ23Tt');

    expect(screen.getByRole('link', { name: /Bandeja de Solicitudes/i })).toHaveAttribute(
      'href',
      '/'
    );
    expect(screen.getByRole('link', { name: /Nueva Solicitud/i })).toHaveAttribute(
      'href',
      '/nueva-solicitud'
    );
    const footer = screen.getByRole('contentinfo');
    expect(footer).toHaveTextContent(/Instituto Nacional de Estadística/i);
    expect(footer).toHaveTextContent(/Sin conexión|Conectando|En vivo/i);
  });

  it('registra una solicitud presencial completa con cascada DPT y muestra confirmación sin salir del panel', async () => {
    const user = userEvent.setup();
    const mockFetcher = createMockDptFetcher();
    const submitSpy = vi.spyOn(ruralidadApi, 'submitPublicEntry').mockResolvedValue({
      id: 'entry-presencial-01',
      status: 'NEW',
      createdAt: '2026-12-07T04:10:00.000Z',
    });

    const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <MemoryRouter initialEntries={['/nueva-solicitud']}>
            <Routes>
              <Route
                path="/nueva-solicitud"
                element={<NewEntryPage fetcher={mockFetcher} />}
              />
              <Route path="/solicitudes/:entryId" element={<div>Detalle solicitud</div>} />
            </Routes>
          </MemoryRouter>
        </ToastProvider>
      </QueryClientProvider>
    );

    // Esperar a que carguen los estados DPT
    await waitFor(() => {
      expect(
        screen.getAllByRole('option', { name: 'Miranda' }).length
      ).toBeGreaterThanOrEqual(2);
    });

    // Completar Sección 1: Información del Solicitante
    await user.type(screen.getByLabelText(/Nombres y Apellidos/i), 'María Elena Gómez');
    await user.type(screen.getByLabelText(/Cédula de Identidad/i), '18456789');
    await user.type(screen.getByLabelText(/Correo Electrónico/i), 'maria.gomez@correo.com');
    await user.selectOptions(screen.getByLabelText(/Entidad Federal/i), 'Miranda');
    await user.type(screen.getByLabelText(/Teléfono celular/i), '1234567');
    await user.type(
      screen.getByLabelText(/Dirección de Habitación/i),
      'Sector El Paso, Calle 4, Casa 12'
    );

    // Completar Sección 2: Período con cascada DPT
    await user.type(screen.getByLabelText(/Año de inicio/i), '2018');
    await user.type(screen.getByLabelText(/Año de culminación/i), '2024');
    await user.selectOptions(screen.getByLabelText(/^Estado/i), 'Miranda');

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Guaicaipuro' })).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText(/^Municipio/i), 'Guaicaipuro');

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Los Teques' })).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText(/^Parroquia/i), 'Los Teques');

    await user.type(screen.getByLabelText(/Centro poblado/i), 'San Pedro de los Altos');
    await user.type(
      screen.getByLabelText(/Institución educativa/i),
      'U.E. Rural San Pedro'
    );

    // Añadir período a la tabla
    await user.click(screen.getByRole('button', { name: /Añadir lugar de trabajo/i }));
    expect(screen.getByText('San Pedro de los Altos')).toBeInTheDocument();
    expect(screen.getByText('U.E. Rural San Pedro')).toBeInTheDocument();

    // Enviar solicitud
    await user.click(screen.getByRole('button', { name: /Registrar Solicitud/i }));

    await waitFor(() => {
      expect(submitSpy).toHaveBeenCalledTimes(1);
    });

    expect(submitSpy).toHaveBeenCalledWith('solicitud-ruralidad', {
      nombres_apellidos: 'María Elena Gómez',
      cedula: 'V-18456789',
      correo: 'maria.gomez@correo.com',
      entidad_federal: 'Miranda',
      telefono: '0412-1234567',
      direccion: 'Sector El Paso, Calle 4, Casa 12',
      periodos: [
        {
          anio_inicio: 2018,
          anio_culminacion: 2024,
          estado: 'Miranda',
          municipio: 'Guaicaipuro',
          parroquia: 'Los Teques',
          centro_poblado: 'San Pedro de los Altos',
          institucion_educativa: 'U.E. Rural San Pedro',
        },
      ],
    });

    // Confirmación con enlace directo al detalle
    expect(
      await screen.findByRole('heading', { name: /Solicitud presencial registrada/i })
    ).toBeInTheDocument();
    expect(screen.getByText('entry-presencial-01')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Revisar solicitud ahora/i })).toHaveAttribute(
      'href',
      '/solicitudes/entry-presencial-01'
    );
  });
});
