import { describe, expect, it } from 'vitest';
import { formatTelegramRequest } from '../src/utils/telegram';

describe('Telegram request summary', () => {
  it('incluye los datos personales, el código y los períodos', () => {
    const text = formatTelegramRequest(
      {
        nombres_apellidos: 'Juan Pérez',
        cedula: 'V-12345678',
        correo: 'juan@example.com',
        entidad_federal: 'Miranda',
        telefono: '0412-1234567',
        direccion: 'Caracas',
        periodos: [
          {
            anio_inicio: 2018,
            anio_culminacion: 2024,
            estado: 'Miranda',
            municipio: 'Los Salias',
            parroquia: 'San Antonio',
            centro_poblado: 'Las Ruinas',
            institucion_educativa: 'E.B. Rural',
          },
        ],
      },
      {
        id: 'referencia-123',
        status: 'NEW',
        createdAt: '2026-12-02T12:00:00.000Z',
      }
    );

    expect(text).toContain('Código de referencia: referencia-123');
    expect(text).toContain('Nombres y apellidos: Juan Pérez');
    expect(text).toContain('Cédula: V-12345678');
    expect(text).toContain('Período 1');
    expect(text).toContain('Institución educativa: E.B. Rural');
  });
});
