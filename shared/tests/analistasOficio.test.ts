import { describe, expect, it } from 'vitest';
import {
  deriveInitialsFromFullName,
  findAnalistaProfile,
  normalizeAnalistasCatalog,
  upsertAnalistaInCatalog,
} from '../src/analistasOficio.js';

describe('@ruralidad/shared: analistasOficio', () => {
  it('deriva iniciales en minúsculas desde nombre y apellido', () => {
    expect(deriveInitialsFromFullName('María Elena Pérez')).toBe('mp');
    expect(deriveInitialsFromFullName('Sofía Gómez')).toBe('sg');
    expect(deriveInitialsFromFullName('Carlos')).toBe('ca');
    expect(deriveInitialsFromFullName('', 'ana_lopez')).toBe('al');
  });

  it('normaliza filas crudas, valida código INE y busca por userId o username', () => {
    const records = normalizeAnalistasCatalog([
      {
        user_id: 'u-10',
        username: 'maria_perez',
        nombre_completo: 'María Pérez',
        iniciales: 'MP',
        codigo_entidad: '13',
        registrado_en: '2026-12-01T10:00:00.000Z',
      },
      {
        user_id: 'u-11',
        username: 'carlos_ruiz',
        nombre_completo: 'Carlos Ruiz',
        iniciales: 'cr',
        codigo_entidad: '99', // inválido -> respaldo 01
      },
    ]);

    expect(records).toHaveLength(2);
    const maria = findAnalistaProfile(records, { userId: 'u-10' });
    expect(maria?.iniciales).toBe('mp');
    expect(maria?.codigo_entidad).toBe('13');

    const carlos = findAnalistaProfile(records, { username: 'CARLOS_RUIZ' });
    expect(carlos?.codigo_entidad).toBe('01');
  });

  it('inserta y actualiza registros sin duplicar por userId o username', () => {
    const initial = normalizeAnalistasCatalog([
      {
        user_id: 'u-10',
        username: 'maria_perez',
        nombre_completo: 'María Pérez',
        iniciales: 'mp',
        codigo_entidad: '13',
        registrado_en: '2026-12-01T10:00:00.000Z',
      },
    ]);

    const updated = upsertAnalistaInCatalog(initial, {
      user_id: 'u-10',
      username: 'maria_perez',
      nombre_completo: 'María Elena Pérez',
      iniciales: 'mep',
      codigo_entidad: '15',
      registrado_en: '2026-12-02T10:00:00.000Z',
    });

    expect(updated).toHaveLength(1);
    expect(updated[0].codigo_entidad).toBe('15');
    expect(updated[0].iniciales).toBe('mep');
  });
});
