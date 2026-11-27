import { describe, it, expect } from 'vitest';
import {
  computeNextOficioNumber,
  isDuplicateOficio,
  resolveDefaultOficioStateCode,
} from '../src/oficioNumber';

describe('shared/oficioNumber', () => {
  it('calcula correlativo secuencial independiente por código de estado empezando en 0000001', () => {
    expect(computeNextOficioNumber('01', [])).toBe('01-0000001');

    const rows = [
      { entryId: 'e1', numero_oficio: '01-0000001' },
      { entryId: 'e1', numero_oficio: '01-0000001' }, // fila repetida por múltiples períodos
      { entryId: 'e2', numero_oficio: '01-0000002' },
      { entryId: 'e3', numero_oficio: '15-0039640' },
    ];

    expect(computeNextOficioNumber('01', rows)).toBe('01-0000003');
    expect(computeNextOficioNumber('15', rows)).toBe('15-0039641');
    expect(computeNextOficioNumber('07', rows)).toBe('07-0000001');
  });

  it('detecta oficios duplicados y resuelve el estado por defecto desde el primer período', () => {
    const rows = [{ numero_oficio: '15-0000001' }];
    expect(isDuplicateOficio('15-0000001', rows)).toBe(true);
    expect(isDuplicateOficio('15-0000002', rows)).toBe(false);

    expect(
      resolveDefaultOficioStateCode({
        entidad_federal: 'Distrito Capital',
        periodos: [
          {
            anio_inicio: 2016,
            anio_culminacion: 2020,
            estado: 'Miranda',
            municipio: 'Pedro Gual',
            parroquia: 'Machurucuto',
            centro_poblado: 'Machurucuto',
            institucion_educativa: 'Escuela',
          },
        ],
      })
    ).toBe('15');

    expect(
      resolveDefaultOficioStateCode({
        entidad_federal: 'Distrito Capital',
        periodos: [],
      })
    ).toBe('01');
  });
});
