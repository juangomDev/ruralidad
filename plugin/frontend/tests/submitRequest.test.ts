import { describe, expect, it, vi } from 'vitest';
import type { RuralidadEntryPayload } from '@ruralidad/shared';
import { SubmissionError, submitRuralidadRequest } from '../src/api/submitRequest';

const SAMPLE_PAYLOAD: RuralidadEntryPayload = {
  nombres_apellidos: 'Juan Carlos Pérez',
  cedula: 'V-24087712',
  correo: 'juan@ine.gob.ve',
  entidad_federal: 'Distrito Capital',
  telefono: '0412-1234567',
  direccion: 'Caracas, Caricuao UD4',
  periodos: [
    {
      anio_inicio: 2016,
      anio_culminacion: 2024,
      estado: 'Miranda',
      municipio: 'Pedro Gual',
      parroquia: 'Machurucuto',
      centro_poblado: 'El Castrero',
      institucion_educativa: 'Escuela Básica Rural',
    },
  ],
};

describe('plugin/submitRuralidadRequest', () => {
  it('traduce HTTP 429 en un SubmissionError claro de límite de envíos', async () => {
    const fetcher = vi.fn(async () =>
      new Response(JSON.stringify({ detail: 'Too many requests' }), {
        status: 429,
        headers: { 'Content-Type': 'application/json' },
      })
    );

    await expect(
      submitRuralidadRequest({
        apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
        formSlug: 'solicitud-ruralidad',
        payload: SAMPLE_PAYLOAD,
        fetcher: fetcher as unknown as typeof fetch,
      })
    ).rejects.toEqual(
      expect.objectContaining<Partial<SubmissionError>>({
        status: 429,
        code: 'RATE_LIMIT_EXCEEDED',
      })
    );
  });

  it('extrae el detalle RFC 7807 en errores de validación del servidor (HTTP 422)', async () => {
    const fetcher = vi.fn(async () =>
      new Response(
        JSON.stringify({
          title: 'Validation Error',
          detail: 'El campo periodos debe contener al menos 1 registro',
          code: 'VALIDATION_FAILED',
        }),
        { status: 422, headers: { 'Content-Type': 'application/json' } }
      )
    );

    await expect(
      submitRuralidadRequest({
        apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
        formSlug: 'solicitud-ruralidad',
        payload: SAMPLE_PAYLOAD,
        fetcher: fetcher as unknown as typeof fetch,
      })
    ).rejects.toEqual(
      expect.objectContaining<Partial<SubmissionError>>({
        status: 422,
        code: 'VALIDATION_FAILED',
        message: 'El campo periodos debe contener al menos 1 registro',
      })
    );
  });

  it('envuelve errores de red o timeout en SubmissionError NETWORK_ERROR (status 0)', async () => {
    const fetcher = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });

    await expect(
      submitRuralidadRequest({
        apiBaseUrl: 'http://divulgacion.ine.gob.ve/api/v1',
        formSlug: 'solicitud-ruralidad',
        payload: SAMPLE_PAYLOAD,
        fetcher: fetcher as unknown as typeof fetch,
      })
    ).rejects.toEqual(
      expect.objectContaining<Partial<SubmissionError>>({
        status: 0,
        code: 'NETWORK_ERROR',
      })
    );
  });
});
