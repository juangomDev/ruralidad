import { describe, it, expect } from 'vitest';
import {
  buildArchivoReferenceCode,
  buildOficioPdfFilename,
  createDefaultGerenciasCatalog,
  deriveAnalystInitials,
  deriveSignerInitials,
  extractStateCodeFromOficio,
  formatCedulaWithDots,
  formatSpanishLongDate,
  mergeGerenciasCatalog,
  resolveGerenciaForOficio,
} from '../src/oficioPdf';

describe('oficioPdf: Catálogo de Gerencias, Resolución por Estado y Formatos', () => {
  it('genera las 25 entidades INE con 01 Sede Central Caracas (Arold Santana) poblado', () => {
    const catalog = createDefaultGerenciasCatalog();
    expect(catalog).toHaveLength(25);
    expect(catalog[0]).toMatchObject({
      codigo_entidad: '01',
      entidad: 'Distrito Capital',
      ciudad: 'Caracas',
      firmante_nombre: 'Arold Santana',
      firmante_iniciales: 'AS',
    });
    expect(catalog.find((r) => r.codigo_entidad === '13')?.ciudad).toBe('Barquisimeto');
    expect(catalog.find((r) => r.codigo_entidad === '15')?.firmante_nombre).toBe('');
  });

  it('resuelve por código de estado del N° de Oficio y cae a respaldo 01 si la entidad no tiene firmante', () => {
    const base = createDefaultGerenciasCatalog();
    const withLara = mergeGerenciasCatalog([
      ...base,
      {
        codigo_entidad: '13',
        entidad: 'Lara',
        ciudad: 'Barquisimeto',
        firmante_nombre: 'María González',
        firmante_iniciales: '',
        firmante_cargo: 'Gerente Estadal de Estadística del Estado Lara',
        pie_pagina: 'Av. Vargas, Barquisimeto, Estado Lara.',
      },
    ]);

    const miranda = resolveGerenciaForOficio('15-0039640', withLara);
    expect(miranda.requestedCode).toBe('15');
    expect(miranda.effectiveCode).toBe('01');
    expect(miranda.usedFallbackToCentral).toBe(true);
    expect(miranda.firmanteNombre).toBe('Arold Santana');
    expect(miranda.ciudad).toBe('Caracas');

    const lara = resolveGerenciaForOficio('13-0000012', withLara);
    expect(lara.requestedCode).toBe('13');
    expect(lara.effectiveCode).toBe('13');
    expect(lara.usedFallbackToCentral).toBe(false);
    expect(lara.firmanteNombre).toBe('María González');
    expect(lara.firmanteIniciales).toBe('MG');
    expect(lara.ciudad).toBe('Barquisimeto');
  });

  it('extrae el código INE de 2 dígitos desde numero_oficio con respaldo 01', () => {
    expect(extractStateCodeFromOficio('15-0039640')).toBe('15');
    expect(extractStateCodeFromOficio('01-0000001')).toBe('01');
    expect(extractStateCodeFromOficio('99-0000001')).toBe('01');
    expect(extractStateCodeFromOficio('invalido')).toBe('01');
    expect(extractStateCodeFromOficio(null)).toBe('01');
  });

  it('deriva iniciales de firmante (MAYÚSCULAS) y analista (minúsculas) limpiando diacríticos', () => {
    expect(deriveSignerInitials('Arold Santana')).toBe('AS');
    expect(deriveSignerInitials('José Ángel Pérez')).toBe('JA');
    expect(deriveAnalystInitials('s.gomez')).toBe('sg');
    expect(deriveAnalystInitials('Arold')).toBe('ar');
    expect(deriveAnalystInitials('')).toBe('an');
  });

  it('construye código de archivo XX/yy YYYYMMDD y fechas largas en español', () => {
    const fixedDate = new Date(2026, 10, 28);
    expect(buildArchivoReferenceCode('AS', 'SG', fixedDate)).toBe('AS/sg 20261128');
    expect(formatSpanishLongDate('2026-11-28')).toBe('28 de noviembre de 2026');
    expect(formatSpanishLongDate(fixedDate)).toBe('28 de noviembre de 2026');
  });

  it('formatea cédulas con puntos de miles y genera el nombre oficial del PDF', () => {
    expect(formatCedulaWithDots('V-24087712')).toBe('V-24.087.712');
    expect(formatCedulaWithDots('E-14224143')).toBe('E-14.224.143');
    expect(buildOficioPdfFilename('15-0039640', 'V-14.224.143')).toBe(
      'Oficio_15-0039640_CI14224143.pdf'
    );
  });
});
