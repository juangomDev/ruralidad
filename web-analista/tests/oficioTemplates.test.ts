import { describe, expect, it } from 'vitest';
import { DEFAULT_OFICIO_FOOTER, type PeriodoCombinado } from '@ruralidad/shared';
import {
  buildOficioNoRuralPdfDocument,
  OficioTemplateNotImplementedError,
} from '../src/pdf/buildOficioNoRuralPdf';
import { OFICIO_TEMPLATES, getOficioTemplate } from '../src/pdf/oficioTemplates';
import { generateOficioPdfBlobLazy } from '../src/pdf/oficioPdfClient';

const SAMPLE_NO_RURAL_PERIODOS: PeriodoCombinado[] = [
  {
    anio_inicio: 2019,
    anio_culminacion: 2022,
    estado: 'Miranda',
    municipio: 'Páez',
    parroquia: 'Río Chico',
    centro_poblado: 'San José de Río Chico',
    institucion_educativa: 'U.E. San José',
    es_rural: false,
    poblacion: 3120,
    censo: '2011',
  },
];

describe('web-analista/oficioTemplates (registro Rural y preparativos No Rural)', () => {
  it('declara la plantilla RURAL implementada y NO_RURAL marcada como Próximamente (no implementada)', () => {
    expect(OFICIO_TEMPLATES.RURAL.implemented).toBe(true);
    expect(OFICIO_TEMPLATES.NO_RURAL.implemented).toBe(false);
    expect(getOficioTemplate('RURAL').type).toBe('RURAL');
    expect(getOficioTemplate('NO_RURAL').type).toBe('NO_RURAL');
  });

  it('el stub buildOficioNoRuralPdfDocument lanza OficioTemplateNotImplementedError hasta conectar su trazado', () => {
    expect(() =>
      buildOficioNoRuralPdfDocument({
        docType: 'NO_RURAL',
        numeroOficio: '15-0039640',
        ciudad: 'Caracas',
        fechaEmision: '2026-11-28',
        fechaSolicitud: '2026-11-20',
        solicitanteNombre: 'MARTHA DIAZ',
        solicitanteCedula: 'V-14224143',
        firmanteNombre: 'Arold Santana',
        firmanteCargo: 'Gerente de Servicios de Atención al Usuario',
        codigoReferencia: 'AS/sg 20261128',
        piePagina: DEFAULT_OFICIO_FOOTER,
        periodos: SAMPLE_NO_RURAL_PERIODOS,
      })
    ).toThrow(OficioTemplateNotImplementedError);
  });

  it('generateOficioPdfBlobLazy rechaza con OficioTemplateNotImplementedError al solicitar NO_RURAL mientras no esté activo', async () => {
    await expect(
      generateOficioPdfBlobLazy({
        docType: 'NO_RURAL',
        numeroOficio: '15-0039640',
        ciudad: 'Caracas',
        fechaEmision: '2026-11-28',
        fechaSolicitud: '2026-11-20',
        solicitanteNombre: 'MARTHA DIAZ',
        solicitanteCedula: 'V-14224143',
        firmanteNombre: 'Arold Santana',
        firmanteCargo: 'Gerente de Servicios de Atención al Usuario',
        codigoReferencia: 'AS/sg 20261128',
        piePagina: DEFAULT_OFICIO_FOOTER,
        periodos: SAMPLE_NO_RURAL_PERIODOS,
        assets: { logo: null, watermark: null },
      })
    ).rejects.toBeInstanceOf(OficioTemplateNotImplementedError);
  });
});
