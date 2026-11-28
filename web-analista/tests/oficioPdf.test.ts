import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createDefaultGerenciasCatalog,
  DEFAULT_OFICIO_FOOTER,
  type PeriodoCombinado,
} from '@ruralidad/shared';
import { buildOficioPdfBytes, buildOficioPdfDocument } from '../src/pdf/buildOficioPdf';
import { appEnv } from '../src/config/env';
import {
  ANALYST_INITIALS_KEY,
  getAnalystInitialsForUser,
  saveAnalystInitialsForUser,
} from '../src/services/analystInitialsStorage';
import { apiClient } from '../src/services/apiClient';
import { gerenciasService } from '../src/services/gerenciasService';
import { clearBrowserStorageAndCaches } from './testStorageUtils';

const TEST_PNG_BYTES = Uint8Array.from(
  atob(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
  ),
  (c) => c.charCodeAt(0)
);

const TEST_JPEG_BYTES = Uint8Array.from(
  atob(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA='
  ),
  (c) => c.charCodeAt(0)
);

function samplePeriodos(count: number): PeriodoCombinado[] {
  return Array.from({ length: count }, (_, idx) => ({
    anio_inicio: 2015 + idx,
    anio_culminacion: 2016 + idx,
    estado: 'Miranda',
    municipio: 'Pedro Gual',
    parroquia: 'Machurucuto',
    centro_poblado: `Centro Poblado ${idx + 1}`,
    institucion_educativa: `U.E. ${idx + 1}`,
    es_rural: idx % 2 === 0,
    poblacion: 800 + idx * 10,
    censo: '2011',
  }));
}

describe('buildOficioPdf (motor jsPDF 1:1 con pdf-v2)', () => {
  it('genera un PDF válido de 2 páginas para una solicitud estándar con 2 períodos', () => {
    const doc = buildOficioPdfDocument({
      numeroOficio: '15-0039640',
      ciudad: 'Caracas',
      fechaEmision: '2026-11-28',
      fechaSolicitud: '2026-11-20',
      solicitanteNombre: 'MARTHA JUVENAL BURGUILOS DIAZ',
      solicitanteCedula: 'V-14224143',
      firmanteNombre: 'Arold Santana',
      firmanteCargo: 'Gerente de Servicios de Atención al Usuario',
      codigoReferencia: 'AS/sg 20261128',
      piePagina: DEFAULT_OFICIO_FOOTER,
      periodos: samplePeriodos(2),
    });

    expect(doc.getNumberOfPages()).toBe(2);

    const bytes = new Uint8Array(doc.output('arraybuffer'));
    const header = String.fromCharCode(...bytes.slice(0, 5));
    expect(header).toBe('%PDF-');
    expect(bytes.byteLength).toBeGreaterThan(2_000);

    const rawText = new TextDecoder('latin1').decode(bytes);
    expect(rawText).toContain('15-0039640');
    expect(rawText).toContain('MARTHA JUVENAL BURGUILOS DIAZ');
    expect(rawText).toContain('V-14.224.143');
    expect(rawText).toContain('AS/sg 20261128');
    expect(rawText).toContain('Centro Poblado 1');
    expect(rawText).toContain('Centro Poblado 2');
  });

  it('incrusta logo JPEG y marca de agua PNG dinámicamente desde input.assets', () => {
    const bytes = buildOficioPdfBytes({
      numeroOficio: '01-0000001',
      ciudad: 'Caracas',
      fechaEmision: '2026-11-28',
      fechaSolicitud: '2026-11-20',
      solicitanteNombre: 'JUAN VERA',
      solicitanteCedula: 'V-12456987',
      firmanteNombre: 'Arold Santana',
      firmanteCargo: 'Gerente de Servicios de Atención al Usuario',
      codigoReferencia: 'AS/sg 20261128',
      piePagina: DEFAULT_OFICIO_FOOTER,
      periodos: samplePeriodos(1),
      assets: {
        logo: { data: TEST_JPEG_BYTES, format: 'JPEG' },
        watermark: { data: TEST_PNG_BYTES, format: 'PNG' },
      },
    });

    const rawText = new TextDecoder('latin1').decode(bytes);
    expect(rawText.startsWith('%PDF-')).toBe(true);
    expect(rawText).toContain('/Subtype /Image');
    expect(rawText).toContain('/DCTDecode');
  });

  it('pagina de forma segura a 3 o más páginas cuando la tabla supera el límite vertical', () => {
    const doc = buildOficioPdfDocument({
      numeroOficio: '01-0000012',
      ciudad: 'Caracas',
      fechaEmision: '2026-11-28',
      fechaSolicitud: '2026-11-18',
      solicitanteNombre: 'Solicitante Extenso',
      solicitanteCedula: 'V-24087712',
      firmanteNombre: 'Arold Santana',
      firmanteCargo: 'Gerente de Servicios de Atención al Usuario',
      codigoReferencia: 'AS/kc 20261128',
      piePagina: DEFAULT_OFICIO_FOOTER,
      periodos: samplePeriodos(26),
    });

    expect(doc.getNumberOfPages()).toBeGreaterThanOrEqual(3);
    const bytes = buildOficioPdfBytes({
      numeroOficio: '01-0000012',
      ciudad: 'Caracas',
      fechaEmision: '2026-11-28',
      fechaSolicitud: '2026-11-18',
      solicitanteNombre: 'Solicitante Extenso',
      solicitanteCedula: 'V-24087712',
      firmanteNombre: 'Arold Santana',
      firmanteCargo: 'Gerente de Servicios de Atención al Usuario',
      codigoReferencia: 'AS/kc 20261128',
      piePagina: DEFAULT_OFICIO_FOOTER,
      periodos: samplePeriodos(26),
    });
    expect(bytes.byteLength).toBeGreaterThan(2_000);
  });
});

describe('analystInitialsStorage', () => {
  beforeEach(() => {
    clearBrowserStorageAndCaches();
  });

  it('sugiere iniciales desde username y recuerda cambios por usuario', () => {
    expect(getAnalystInitialsForUser('sofia.gomez')).toBe('sg');
    saveAnalystInitialsForUser('sofia.gomez', 'SG-99');
    expect(getAnalystInitialsForUser('sofia.gomez')).toBe('sg');

    saveAnalystInitialsForUser('sofia.gomez', 'mr');
    expect(getAnalystInitialsForUser('sofia.gomez')).toBe('mr');
    expect(getAnalystInitialsForUser('otro.usuario')).toBe('ou');
    expect(localStorage.getItem(ANALYST_INITIALS_KEY)).toContain('"sofia.gomez":"mr"');
  });

  it('sincroniza iniciales cuando otra pestaña actualiza localStorage mediante evento storage', () => {
    saveAnalystInitialsForUser('sofia.gomez', 'sg');
    expect(getAnalystInitialsForUser('sofia.gomez')).toBe('sg');

    localStorage.setItem(ANALYST_INITIALS_KEY, JSON.stringify({ 'sofia.gomez': 'zz' }));
    window.dispatchEvent(
      new StorageEvent('storage', {
        key: ANALYST_INITIALS_KEY,
        newValue: JSON.stringify({ 'sofia.gomez': 'zz' }),
      })
    );

    expect(getAnalystInitialsForUser('sofia.gomez')).toBe('zz');
  });
});

describe('gerenciasService', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('devuelve catálogo local de 25 entidades cuando gerencias-oficio.json aún no existe ni hay shortCode configurado', async () => {
    const origShortCode = appEnv.oficioConfigShortCode;
    appEnv.oficioConfigShortCode = '';
    try {
      const reqSpy = vi.spyOn(apiClient, 'request').mockResolvedValueOnce({ tables: [] });

      const state = await gerenciasService.loadCatalog('folder-sol-1');
      expect(reqSpy).toHaveBeenCalledWith(
        expect.stringContaining('/api/v1/tables?folderId=folder-sol-1'),
        expect.objectContaining({ method: 'GET' })
      );
      expect(state.isPersisted).toBe(false);
      expect(state.tableId).toBeNull();
      expect(state.records).toHaveLength(25);
      expect(state.records[0].firmante_nombre).toBe('Arold Santana');
    } finally {
      appEnv.oficioConfigShortCode = origShortCode;
    }
  });

  it('descubre gerencias-oficio.json, carga filas de /t/:shortCode y fusiona las 25 entidades', async () => {
    const reqSpy = vi
      .spyOn(apiClient, 'request')
      .mockResolvedValueOnce({
        tables: [
          {
            id: 'tbl-ger-1',
            shortCode: 'GerXYZ123',
            tableName: 'gerencias-oficio.json',
            folderId: 'folder-sol-1',
          },
        ],
      })
      .mockResolvedValueOnce([
        {
          codigo_entidad: '13',
          entidad: 'Lara',
          ciudad: 'Barquisimeto',
          firmante_nombre: 'Carlos Pérez',
          firmante_iniciales: 'CP',
          firmante_cargo: 'Gerente Estadal Lara',
          pie_pagina: 'Av. Lara, Barquisimeto\n(0251) 555-0100',
        },
      ]);

    const state = await gerenciasService.loadCatalog('folder-sol-1');
    expect(reqSpy).toHaveBeenCalledTimes(2);
    expect(state.isPersisted).toBe(true);
    expect(state.tableId).toBe('tbl-ger-1');
    expect(state.shortCode).toBe('GerXYZ123');
    expect(state.records).toHaveLength(25);
    const lara = state.records.find((r) => r.codigo_entidad === '13');
    expect(lara?.firmante_nombre).toBe('Carlos Pérez');
    expect(lara?.ciudad).toBe('Barquisimeto');
  });

  it('crea con POST cuando tableId es null y no existe tabla previa, y actualiza con PUT Hot-Swap cuando ya existe', async () => {
    const origShortCode = appEnv.oficioConfigShortCode;
    appEnv.oficioConfigShortCode = '';
    try {
      const catalog = createDefaultGerenciasCatalog();
      const reqSpy = vi
        .spyOn(apiClient, 'request')
        .mockResolvedValueOnce({ tables: [] })
        .mockResolvedValueOnce({
          id: 'tbl-new-1',
          shortCode: 'NewCode01',
          tableName: 'gerencias-oficio.json',
        })
        .mockResolvedValueOnce({
          table: {
            id: 'tbl-new-1',
            shortCode: 'NewCode01',
            tableName: 'gerencias-oficio.json',
          },
        });

      const created = await gerenciasService.saveCatalog({
        folderId: 'folder-sol-1',
        tableId: null,
        records: catalog,
      });
      expect(created.tableId).toBe('tbl-new-1');
      expect(reqSpy).toHaveBeenNthCalledWith(
        2,
        '/api/v1/tables',
        expect.objectContaining({ method: 'POST', body: expect.any(FormData) })
      );

      const updated = await gerenciasService.saveCatalog({
        folderId: 'folder-sol-1',
        tableId: 'tbl-new-1',
        records: catalog,
      });
      expect(updated.shortCode).toBe('NewCode01');
      expect(reqSpy).toHaveBeenNthCalledWith(
        3,
        '/api/v1/tables/tbl-new-1',
        expect.objectContaining({ method: 'PUT', body: expect.any(FormData) })
      );
    } finally {
      appEnv.oficioConfigShortCode = origShortCode;
    }
  });

  it('resuelve el tableId globalmente por shortCode (Pr2Yy8k946) si está en otra carpeta y guarda con PUT sin duplicar', async () => {
    const origShortCode = appEnv.oficioConfigShortCode;
    appEnv.oficioConfigShortCode = 'Pr2Yy8k946';

    try {
      const catalog = createDefaultGerenciasCatalog();
      const reqSpy = vi
        .spyOn(apiClient, 'request')
        .mockResolvedValueOnce({ tables: [] }) // No está dentro de folder-sol-1
        .mockResolvedValueOnce({
          tables: [
            {
              id: 'tbl-pr2-global',
              shortCode: 'Pr2Yy8k946',
              tableName: 'gerencias-oficio.json',
              folderId: 'folder-other',
            },
          ],
        })
        .mockResolvedValueOnce({
          table: {
            id: 'tbl-pr2-global',
            shortCode: 'Pr2Yy8k946',
            tableName: 'gerencias-oficio.json',
          },
        });

      const saved = await gerenciasService.saveCatalog({
        folderId: 'folder-sol-1',
        tableId: null,
        records: catalog,
      });

      expect(saved.tableId).toBe('tbl-pr2-global');
      expect(saved.shortCode).toBe('Pr2Yy8k946');
      expect(reqSpy).toHaveBeenNthCalledWith(
        3,
        '/api/v1/tables/tbl-pr2-global',
        expect.objectContaining({ method: 'PUT', body: expect.any(FormData) })
      );
    } finally {
      appEnv.oficioConfigShortCode = origShortCode;
    }
  });
});
