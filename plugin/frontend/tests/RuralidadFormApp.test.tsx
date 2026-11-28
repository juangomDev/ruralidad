import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RuralidadFormApp } from '../src/components/RuralidadFormApp';

function createMockFetcher() {
  return vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    if (url.includes('/t/LbSczxHwXc?father=root-1')) {
      return new Response(
        JSON.stringify([
          { id: 'st-01', name: 'Distrito Capital', code: '01', father: 'root-1' },
          { id: 'st-15', name: 'Miranda', code: '15', father: 'root-1' },
        ]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('/t/LbSczxHwXc?father=st-15')) {
      return new Response(
        JSON.stringify([{ id: 'mun-pg', name: 'Pedro Gual', code: '1501', father: 'st-15' }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.includes('/t/LbSczxHwXc?father=mun-pg')) {
      return new Response(
        JSON.stringify([{ id: 'par-ma', name: 'Machurucuto', code: '150101', father: 'mun-pg' }]),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    if (url.endsWith('/api/v1/public/forms/solicitud-ruralidad/entries') && init?.method === 'POST') {
      return new Response(
        JSON.stringify({
          id: '11111111-2222-4333-8444-555555555555',
          status: 'NEW',
          createdAt: '2026-11-27T04:00:00.000Z',
        }),
        { status: 201, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(JSON.stringify({ detail: 'Not found' }), { status: 404 });
  });
}

describe('Plugin WordPress: RuralidadFormApp', () => {
  it('completa Paso 1 y Paso 2 con cascada DPT y envía 1 sola solicitud al backend', async () => {
    const user = userEvent.setup();
    const mockFetch = createMockFetcher();

    render(
      <RuralidadFormApp
        config={{
          apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
          formSlug: 'solicitud-ruralidad',
          dptShortCode: 'LbSczxHwXc',
          dptRootId: 'root-1',
        }}
        fetcher={mockFetch as unknown as typeof fetch}
      />
    );

    // Esperar carga de estados DPT
    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Distrito Capital' })).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/Nombres y Apellidos/i), 'Juan Carlos Pérez');
    await user.type(screen.getByLabelText(/Cédula de Identidad/i), '24087712');
    await user.type(screen.getByLabelText(/Correo Electrónico/i), 'juan@ine.gob.ve');
    await user.selectOptions(screen.getByLabelText(/Entidad Federal/i), 'Distrito Capital');
    await user.type(screen.getByLabelText(/Teléfono celular/i), '1234567');
    await user.type(screen.getByLabelText(/Dirección de Habitación/i), 'Caracas, Caricuao UD4');

    await user.click(screen.getByRole('button', { name: /Continuar a períodos y ubicación/i }));

    expect(screen.getByText(/Paso 2: Períodos y Ubicación Geográfica/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Enviar Solicitud de Ruralidad/i })).toBeDisabled();

    // Llenar un período con cascada DPT
    await user.type(screen.getByLabelText(/Año de inicio/i), '2016');
    await user.type(screen.getByLabelText(/Año de culminación/i), '2026');
    await user.selectOptions(screen.getByLabelText(/^Estado/i), 'Miranda');

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Pedro Gual' })).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText(/^Municipio/i), 'Pedro Gual');

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Machurucuto' })).toBeInTheDocument();
    });
    await user.selectOptions(screen.getByLabelText(/^Parroquia/i), 'Machurucuto');
    await user.type(screen.getByLabelText(/Centro poblado/i), 'El Castrero');
    await user.type(screen.getByLabelText(/Institución educativa/i), 'Escuela Básica Rural');

    await user.click(screen.getByRole('button', { name: /Añadir Otro Lugar de Trabajo/i }));

    expect(screen.getByText('1 registro')).toBeInTheDocument();
    expect(screen.getByText('El Castrero')).toBeInTheDocument();

    const submitBtn = screen.getByRole('button', { name: /Enviar Solicitud de Ruralidad/i });
    expect(submitBtn).toBeEnabled();
    await user.click(submitBtn);

    await waitFor(() => {
      expect(screen.getByText(/Solicitud de Ruralidad Registrada/i)).toBeInTheDocument();
    });
    expect(screen.getByText('11111111-2222-4333-8444-555555555555')).toBeInTheDocument();

    const postCall = mockFetch.mock.calls.find(([, init]) => init?.method === 'POST');
    expect(postCall).toBeTruthy();
    expect(String(postCall?.[0])).toBe(
      'http://divulgacion.ine.gob.ve/api/v1/api/v1/public/forms/solicitud-ruralidad/entries'
    );
    const sentBody = JSON.parse(String(postCall?.[1]?.body));
    expect(sentBody).toEqual({
      nombres_apellidos: 'Juan Carlos Pérez',
      cedula: 'V-24087712',
      correo: 'juan@ine.gob.ve',
      entidad_federal: 'Distrito Capital',
      telefono: '0412-1234567',
      direccion: 'Caracas, Caricuao UD4',
      periodos: [
        {
          anio_inicio: 2016,
          anio_culminacion: 2026,
          estado: 'Miranda',
          municipio: 'Pedro Gual',
          parroquia: 'Machurucuto',
          centro_poblado: 'El Castrero',
          institucion_educativa: 'Escuela Básica Rural',
        },
      ],
    });
  });

  it('impide avanzar al Paso 2 cuando faltan campos obligatorios en Paso 1', async () => {
    const user = userEvent.setup();
    const mockFetch = createMockFetcher();

    render(
      <RuralidadFormApp
        config={{
          apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
          formSlug: 'solicitud-ruralidad',
          dptShortCode: 'LbSczxHwXc',
          dptRootId: 'root-1',
        }}
        fetcher={mockFetch as unknown as typeof fetch}
      />
    );

    await user.click(screen.getByRole('button', { name: /Continuar a períodos y ubicación/i }));
    expect(screen.getByText(/Ingrese sus nombres y apellidos completos/i)).toBeInTheDocument();
    expect(screen.queryByText(/Paso 2: Períodos y Ubicación Geográfica/i)).not.toBeInTheDocument();
  });

  it('edita un período en sitio y ajusta editingIndex si se elimina una fila anterior', async () => {
    const user = userEvent.setup();
    const mockFetch = createMockFetcher();

    render(
      <RuralidadFormApp
        config={{
          apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
          formSlug: 'solicitud-ruralidad',
          dptShortCode: 'LbSczxHwXc',
          dptRootId: 'root-1',
        }}
        fetcher={mockFetch as unknown as typeof fetch}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Distrito Capital' })).toBeInTheDocument();
    });

    await user.type(screen.getByLabelText(/Nombres y Apellidos/i), 'Ana Gómez');
    await user.type(screen.getByLabelText(/Cédula de Identidad/i), '18555444');
    await user.type(screen.getByLabelText(/Correo Electrónico/i), 'ana@ine.gob.ve');
    await user.selectOptions(screen.getByLabelText(/Entidad Federal/i), 'Distrito Capital');
    await user.type(screen.getByLabelText(/Teléfono celular/i), '7654321');
    await user.type(screen.getByLabelText(/Dirección de Habitación/i), 'Caracas, El Valle');
    await user.click(screen.getByRole('button', { name: /Continuar a períodos y ubicación/i }));

    // Añadir período #1
    await user.type(screen.getByLabelText(/Año de inicio/i), '2015');
    await user.type(screen.getByLabelText(/Año de culminación/i), '2018');
    await user.selectOptions(screen.getByLabelText(/^Estado/i), 'Miranda');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Pedro Gual' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText(/^Municipio/i), 'Pedro Gual');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Machurucuto' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText(/^Parroquia/i), 'Machurucuto');
    await user.type(screen.getByLabelText(/Centro poblado/i), 'Caserío Uno');
    await user.type(screen.getByLabelText(/Institución educativa/i), 'Escuela Uno');
    await user.click(screen.getByRole('button', { name: /Añadir Otro Lugar de Trabajo/i }));

    // Añadir período #2
    await user.type(screen.getByLabelText(/Año de inicio/i), '2019');
    await user.type(screen.getByLabelText(/Año de culminación/i), '2024');
    await user.selectOptions(screen.getByLabelText(/^Estado/i), 'Miranda');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Pedro Gual' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText(/^Municipio/i), 'Pedro Gual');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Machurucuto' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText(/^Parroquia/i), 'Machurucuto');
    await user.type(screen.getByLabelText(/Centro poblado/i), 'Caserío Dos');
    await user.type(screen.getByLabelText(/Institución educativa/i), 'Escuela Dos');
    await user.click(screen.getByRole('button', { name: /Añadir Otro Lugar de Trabajo/i }));
    expect(screen.getByText('2 registros')).toBeInTheDocument();

    // Editar período #2 y, mientras está abierto en edición, eliminar período #1
    await user.click(screen.getByRole('button', { name: 'Editar período 2' }));
    await waitFor(() => {
      expect(screen.getByDisplayValue('Caserío Dos')).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Eliminar período 1' }));

    const centroInput = screen.getByLabelText(/Centro poblado/i);
    await user.clear(centroInput);
    await user.type(centroInput, 'Caserío Dos Editado');
    await user.click(screen.getByRole('button', { name: /Guardar Cambios del Período/i }));

    expect(screen.getByText('1 registro')).toBeInTheDocument();
    expect(screen.getByText('Caserío Dos Editado')).toBeInTheDocument();
    expect(screen.queryByText('Caserío Uno')).not.toBeInTheDocument();
  });

  it('advierte en el primer clic si hay borrador de período sin añadir y permite confirmar envío en el segundo clic', async () => {
    const user = userEvent.setup();
    const mockFetch = createMockFetcher();

    render(
      <RuralidadFormApp
        config={{
          apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
          formSlug: 'solicitud-ruralidad',
          dptShortCode: 'LbSczxHwXc',
          dptRootId: 'root-1',
        }}
        fetcher={mockFetch as unknown as typeof fetch}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Distrito Capital' })).toBeInTheDocument();
    });
    await user.type(screen.getByLabelText(/Nombres y Apellidos/i), 'Luis Torres');
    await user.type(screen.getByLabelText(/Cédula de Identidad/i), '20111222');
    await user.type(screen.getByLabelText(/Correo Electrónico/i), 'luis@ine.gob.ve');
    await user.selectOptions(screen.getByLabelText(/Entidad Federal/i), 'Distrito Capital');
    await user.type(screen.getByLabelText(/Teléfono celular/i), '5551234');
    await user.type(screen.getByLabelText(/Dirección de Habitación/i), 'Caracas, Catia');
    await user.click(screen.getByRole('button', { name: /Continuar a períodos y ubicación/i }));

    // Registrar 1 período válido
    await user.type(screen.getByLabelText(/Año de inicio/i), '2018');
    await user.type(screen.getByLabelText(/Año de culminación/i), '2022');
    await user.selectOptions(screen.getByLabelText(/^Estado/i), 'Miranda');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Pedro Gual' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText(/^Municipio/i), 'Pedro Gual');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Machurucuto' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText(/^Parroquia/i), 'Machurucuto');
    await user.type(screen.getByLabelText(/Centro poblado/i), 'El Castrero');
    await user.type(screen.getByLabelText(/Institución educativa/i), 'Escuela Rural');
    await user.click(screen.getByRole('button', { name: /Añadir Otro Lugar de Trabajo/i }));

    // Escribir texto parcial sin pulsar Añadir
    await user.type(screen.getByLabelText(/Año de inicio/i), '2023');

    const submitBtn = screen.getByRole('button', { name: /Enviar Solicitud de Ruralidad/i });
    await user.click(submitBtn);
    expect(screen.getByText(/Tiene datos escritos en el formulario de período sin agregar/i)).toBeInTheDocument();
    expect(mockFetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(false);

    // Segundo clic confirma el envío solo con los registrados
    await user.click(submitBtn);
    await waitFor(() => {
      expect(screen.getByText(/Solicitud de Ruralidad Registrada/i)).toBeInTheDocument();
    });
    expect(mockFetch.mock.calls.some(([, init]) => init?.method === 'POST')).toBe(true);
  });

  it('muestra error HTTP 429 del servidor en pantalla sin perder los períodos cargados', async () => {
    const user = userEvent.setup();
    const baseFetch = createMockFetcher();
    const rateLimitedFetch = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      if (init?.method === 'POST') {
        return new Response(JSON.stringify({ detail: 'Rate limit' }), {
          status: 429,
          headers: { 'Content-Type': 'application/json' },
        });
      }
      return baseFetch(input, init);
    });

    render(
      <RuralidadFormApp
        config={{
          apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
          formSlug: 'solicitud-ruralidad',
          dptShortCode: 'LbSczxHwXc',
          dptRootId: 'root-1',
        }}
        fetcher={rateLimitedFetch as unknown as typeof fetch}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole('option', { name: 'Distrito Capital' })).toBeInTheDocument();
    });
    await user.type(screen.getByLabelText(/Nombres y Apellidos/i), 'Pedro Salas');
    await user.type(screen.getByLabelText(/Cédula de Identidad/i), '17333444');
    await user.type(screen.getByLabelText(/Correo Electrónico/i), 'pedro@ine.gob.ve');
    await user.selectOptions(screen.getByLabelText(/Entidad Federal/i), 'Distrito Capital');
    await user.type(screen.getByLabelText(/Teléfono celular/i), '8889999');
    await user.type(screen.getByLabelText(/Dirección de Habitación/i), 'Caracas, Chacao');
    await user.click(screen.getByRole('button', { name: /Continuar a períodos y ubicación/i }));

    await user.type(screen.getByLabelText(/Año de inicio/i), '2019');
    await user.type(screen.getByLabelText(/Año de culminación/i), '2023');
    await user.selectOptions(screen.getByLabelText(/^Estado/i), 'Miranda');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Pedro Gual' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText(/^Municipio/i), 'Pedro Gual');
    await waitFor(() => expect(screen.getByRole('option', { name: 'Machurucuto' })).toBeInTheDocument());
    await user.selectOptions(screen.getByLabelText(/^Parroquia/i), 'Machurucuto');
    await user.type(screen.getByLabelText(/Centro poblado/i), 'El Castrero');
    await user.type(screen.getByLabelText(/Institución educativa/i), 'Escuela Rural');
    await user.click(screen.getByRole('button', { name: /Añadir Otro Lugar de Trabajo/i }));

    await user.click(screen.getByRole('button', { name: /Enviar Solicitud de Ruralidad/i }));

    expect(await screen.findByText(/límite de envíos/i)).toBeInTheDocument();
    expect(screen.getByText('El Castrero')).toBeInTheDocument();
    expect(screen.queryByText(/Solicitud de Ruralidad Registrada/i)).not.toBeInTheDocument();
  });
});
