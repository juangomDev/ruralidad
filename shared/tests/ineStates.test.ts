import { describe, it, expect } from 'vitest';
import { getIneStateByCode, INE_STATES, padStateCode, resolveIneStateCode } from '../src/ineStates';

describe('shared/ineStates', () => {
  it('contiene exactamente las 25 entidades federales con códigos 01..25', () => {
    expect(INE_STATES).toHaveLength(25);
    expect(getIneStateByCode('1')?.name).toBe('Distrito Capital');
    expect(getIneStateByCode('15')?.name).toBe('Miranda');
    expect(getIneStateByCode('24')?.name).toBe('La Guaira');
    expect(getIneStateByCode('25')?.name).toBe('Dependencias');
  });

  it('resuelve códigos sin sensibilidad a acentos, mayúsculas o alias históricos', () => {
    expect(resolveIneStateCode('distrito capital')).toBe('01');
    expect(resolveIneStateCode('Tachira')).toBe('20');
    expect(resolveIneStateCode('Vargas')).toBe('24');
    expect(resolveIneStateCode('Dependencias Federales')).toBe('25');
    expect(padStateCode(5)).toBe('05');
  });

  it('prioriza el código devuelto dinámicamente por la tabla DPT', () => {
    const code = resolveIneStateCode('Miranda', [
      { id: '1', name: 'Miranda', code: '15', father: 'root' },
    ]);
    expect(code).toBe('15');
  });
});
