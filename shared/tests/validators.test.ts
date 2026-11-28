import { describe, it, expect } from 'vitest';
import {
  buildEntryPayload,
  formatCedula,
  formatPhone,
  hasPartialPeriodoDraft,
  isValidCedula,
  isValidOficioNumber,
  isValidPhone,
  validatePeriodoDraft,
  validatePeriodosResolution,
  validatePersonalData,
  validateRejectionReason,
} from '../src/validators';

describe('shared/validators', () => {
  it('formatea y valida cédula y teléfono venezolano preservando ceros iniciales', () => {
    expect(formatCedula('V', '24.087.712')).toBe('V-24087712');
    expect(isValidCedula('V-24087712')).toBe(true);
    expect(isValidCedula('E-123456')).toBe(true);
    expect(isValidCedula('V-12345')).toBe(false);

    expect(formatPhone('0412', '123-4567')).toBe('0412-1234567');
    expect(isValidPhone('0412-1234567')).toBe(true);
    expect(isValidPhone('0414-9999999')).toBe(true);
    expect(isValidPhone('0412-123456')).toBe(false);
  });

  it('valida Paso 1 completo y reporta errores específicos por campo', () => {
    const invalidErrors = validatePersonalData({
      nombres_apellidos: 'Jo',
      cedulaPrefix: 'V',
      cedulaNumber: '123',
      correo: 'invalido',
      entidad_federal: '',
      phoneOperator: '0412',
      phoneNumber: '123',
      direccion: 'abc',
    });
    expect(Object.keys(invalidErrors)).toEqual([
      'nombres_apellidos',
      'cedulaNumber',
      'correo',
      'entidad_federal',
      'phoneNumber',
      'direccion',
    ]);

    const validErrors = validatePersonalData({
      nombres_apellidos: 'Juan Carlos Pérez',
      cedulaPrefix: 'V',
      cedulaNumber: '12345678',
      correo: 'juan@correo.com',
      entidad_federal: 'Distrito Capital',
      phoneOperator: '0412',
      phoneNumber: '1234567',
      direccion: 'Caracas - Caricuao UD4',
    });
    expect(validErrors).toEqual({});
  });

  it('valida períodos exigiendo anio_culminacion >= anio_inicio y todos los campos DPT', () => {
    const badRange = validatePeriodoDraft(
      {
        anio_inicio: '2022',
        anio_culminacion: '2020',
        estado: 'Miranda',
        municipio: 'Pedro Gual',
        parroquia: 'Machurucuto',
        centro_poblado: 'Machurucuto',
        institucion_educativa: 'Escuela Básica Rural',
      },
      2026
    );
    expect(badRange.errors.anio_culminacion).toBeTruthy();
    expect(badRange.value).toBeUndefined();

    const ok = validatePeriodoDraft(
      {
        anio_inicio: '2016',
        anio_culminacion: '2026',
        estado: 'Miranda',
        municipio: 'Pedro Gual',
        parroquia: 'Machurucuto',
        centro_poblado: 'El Castrero',
        institucion_educativa: 'Escuela Básica Rural Las Flores',
      },
      2026
    );
    expect(ok.errors).toEqual({});
    expect(ok.value).toEqual({
      anio_inicio: 2016,
      anio_culminacion: 2026,
      estado: 'Miranda',
      municipio: 'Pedro Gual',
      parroquia: 'Machurucuto',
      centro_poblado: 'El Castrero',
      institucion_educativa: 'Escuela Básica Rural Las Flores',
    });
  });

  it('detecta borrador parcial de período y arma entryPayload limpio', () => {
    expect(
      hasPartialPeriodoDraft({
        anio_inicio: '',
        anio_culminacion: '',
        estado: '',
        municipio: '',
        parroquia: '',
        centro_poblado: '',
        institucion_educativa: '',
      })
    ).toBe(false);

    expect(
      hasPartialPeriodoDraft({
        anio_inicio: '2018',
        anio_culminacion: '',
        estado: '',
        municipio: '',
        parroquia: '',
        centro_poblado: '',
        institucion_educativa: '',
      })
    ).toBe(true);

    const payload = buildEntryPayload(
      {
        nombres_apellidos: '  Kelvis Croquer  ',
        cedulaPrefix: 'V',
        cedulaNumber: '24087712',
        correo: ' kelvis@ine.gob.ve ',
        entidad_federal: 'Distrito Capital',
        phoneOperator: '0414',
        phoneNumber: '7654321',
        direccion: ' Caricuao ',
      },
      [
        {
          anio_inicio: 2016,
          anio_culminacion: 2026,
          estado: 'Miranda',
          municipio: 'Pedro Gual',
          parroquia: 'Machurucuto',
          centro_poblado: 'Machurucuto',
          institucion_educativa: 'U.E. Machurucuto',
        },
      ]
    );

    expect(payload.cedula).toBe('V-24087712');
    expect(payload.telefono).toBe('0414-7654321');
    expect(payload.nombres_apellidos).toBe('Kelvis Croquer');
  });

  it('valida dictamen de períodos del analista, N° de oficio y motivo de descarte', () => {
    const missingRural = validatePeriodosResolution([
      { es_rural: null, poblacion: '850', censo: '2011' },
    ]);
    expect(missingRural.valid).toBe(false);
    expect(missingRural.rowErrors[0].es_rural).toBeTruthy();

    const validRes = validatePeriodosResolution([
      { es_rural: true, poblacion: '850', censo: '2011' },
      { es_rural: false, poblacion: '12500', censo: '2001' },
    ]);
    expect(validRes.valid).toBe(true);
    expect(validRes.values).toEqual([
      { es_rural: true, poblacion: 850, censo: '2011' },
      { es_rural: false, poblacion: 12500, censo: '2001' },
    ]);

    expect(isValidOficioNumber('01-0000001')).toBe(true);
    expect(isValidOficioNumber('15-0039640')).toBe(true);
    expect(isValidOficioNumber('15-123')).toBe(false);

    expect(validateRejectionReason('mal')).not.toBeNull();
    expect(validateRejectionReason('Centro poblado inexistente en la parroquia.')).toBeNull();
  });

  it('rechaza números de oficio con código de entidad fuera de 01..25 o correlativo 0000000', () => {
    const cases: Array<[string, boolean]> = [
      ['01-0000001', true],
      ['15-0039640', true],
      ['25-9999999', true],
      ['00-0000001', false],
      ['26-0000001', false],
      ['99-0000001', false],
      ['01-0000000', false],
      ['15-123', false],
      ['', false],
    ];

    for (const [candidate, expected] of cases) {
      expect(isValidOficioNumber(candidate), `oficio "${candidate}"`).toBe(expected);
    }
  });
});
