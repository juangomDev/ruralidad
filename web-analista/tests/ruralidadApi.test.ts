import { describe, it, expect } from 'vitest';
import { groupOpenTableRowsToEntries } from '../src/services/ruralidadApi';

describe('web-analista/ruralidadApi groupOpenTableRowsToEntries', () => {
  it('reagrupa múltiples filas de períodos por entryId y aplica filtro mensual', () => {
    const entries = groupOpenTableRowsToEntries(
      [
        {
          id: 'e1_1',
          entryId: 'e1',
          itemIndex: 1,
          nombres_apellidos: 'Kelvis Croquer',
          cedula: 'V-24087712',
          correo: 'kelvis@ine.gob.ve',
          entidad_federal: 'Distrito Capital',
          telefono: '0412-1234567',
          direccion: 'Caricuao',
          anio_inicio: 2016,
          anio_culminacion: 2020,
          estado: 'Miranda',
          municipio: 'Pedro Gual',
          parroquia: 'Machurucuto',
          centro_poblado: 'Machurucuto',
          institucion_educativa: 'Escuela 1',
          status: 'VALID',
          numero_oficio: '15-0000001',
          createdAt: '2026-11-26T10:00:00.000Z',
        },
        {
          id: 'e1_2',
          entryId: 'e1',
          itemIndex: 2,
          nombres_apellidos: 'Kelvis Croquer',
          cedula: 'V-24087712',
          anio_inicio: 2021,
          anio_culminacion: 2026,
          estado: 'Miranda',
          municipio: 'Pedro Gual',
          parroquia: 'Machurucuto',
          centro_poblado: 'El Castrero',
          institucion_educativa: 'Escuela 2',
          status: 'VALID',
          numero_oficio: '15-0000001',
          createdAt: '2026-11-26T10:00:00.000Z',
        },
        {
          id: 'e2_1',
          entryId: 'e2',
          itemIndex: 1,
          nombres_apellidos: 'Otro Solicitante',
          cedula: 'V-11111111',
          estado: 'Aragua',
          status: 'NEW',
          createdAt: '2026-10-15T10:00:00.000Z',
        },
      ],
      '2026-11'
    );

    expect(entries).toHaveLength(1);
    expect(entries[0].id).toBe('e1');
    expect(entries[0].entryPayload.periodos).toHaveLength(2);
    expect(entries[0].resolutionPayload?.numero_oficio).toBe('15-0000001');
  });

  it('ordena los períodos por itemIndex cuando las filas de la Tabla Abierta llegan desordenadas', () => {
    const entries = groupOpenTableRowsToEntries([
      {
        id: 'e1_2',
        entryId: 'e1',
        itemIndex: 2,
        nombres_apellidos: 'Juan Vera',
        cedula: 'V-12456987',
        entidad_federal: 'Distrito Capital',
        anio_inicio: 2015,
        anio_culminacion: 2019,
        estado: 'Anzoátegui',
        municipio: 'Carvajal',
        parroquia: 'Santa Bárbara',
        centro_poblado: 'Segundo Centro',
        institucion_educativa: 'Escuela 2',
        status: 'VALID',
        numero_oficio: '01-0000001',
        createdAt: '2026-11-27T10:00:00.000Z',
      },
      {
        id: 'e1_1',
        entryId: 'e1',
        itemIndex: 1,
        nombres_apellidos: 'Juan Vera',
        cedula: 'V-12456987',
        entidad_federal: 'Distrito Capital',
        anio_inicio: 2020,
        anio_culminacion: 2026,
        estado: 'Lara',
        municipio: 'Crespo',
        parroquia: 'Fréitez',
        centro_poblado: 'Primer Centro',
        institucion_educativa: 'Escuela 1',
        status: 'VALID',
        numero_oficio: '01-0000001',
        createdAt: '2026-11-27T10:00:00.000Z',
      },
    ]);

    expect(entries).toHaveLength(1);
    expect(entries[0].entryPayload.periodos.map((p) => p.centro_poblado)).toEqual([
      'Primer Centro',
      'Segundo Centro',
    ]);
  });
});
