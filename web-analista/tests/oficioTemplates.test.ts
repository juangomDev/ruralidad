import { describe, expect, it } from 'vitest';
import { DEFAULT_OFICIO_FOOTER, type PeriodoCombinado } from '@ruralidad/shared';
import { buildOficioNoRuralPdfDocument } from '../src/pdf/buildOficioNoRuralPdf';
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

const SAMPLE_POPULATION_ROWS = [
  {
    id: 'estado-miranda',
    entidadFederal: 'Estado Miranda',
    hombres: 1_124_640,
    mujeres: 1_206_232,
  },
  {
    id: 'municipio-sucre',
    entidadFederal: 'Municipio Sucre',
    hombres: 46_914,
    mujeres: 113_576,
  },
  {
    id: 'parroquia-la-dolorita',
    entidadFederal: 'Parroquia La Dolorita',
    hombres: 4_304,
    mujeres: 11_629,
  },
];

function sampleInput() {
  return {
    docType: 'NO_RURAL' as const,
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
    noRuralPopulationRows: SAMPLE_POPULATION_ROWS,
  };
}

describe('web-analista/oficioTemplates', () => {
  it('declara implementadas las plantillas Rural y No Rural', () => {
    expect(OFICIO_TEMPLATES.RURAL.implemented).toBe(true);
    expect(OFICIO_TEMPLATES.NO_RURAL.implemented).toBe(true);
    expect(getOficioTemplate('RURAL').type).toBe('RURAL');
    expect(getOficioTemplate('NO_RURAL').type).toBe('NO_RURAL');
  });

  it('genera el PDF No Rural de 2 páginas con sello en ambas páginas, sin marca de agua del Rural, con Analista Responsable y Certificación', () => {
    const fakePng = Uint8Array.from(
      atob(
        'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=='
      ),
      (c) => c.charCodeAt(0)
    );
    const doc = buildOficioNoRuralPdfDocument({
      ...sampleInput(),
      analistaResponsable: 'Jennifer Vera',
      assets: {
        logo: null,
        watermark: { data: fakePng, format: 'PNG' },
        seal: { data: fakePng, format: 'PNG' },
        noRuralHeader: null,
      },
    });
    const bytes = new Uint8Array(doc.output('arraybuffer'));
    const rawText = new TextDecoder('latin1').decode(bytes);

    expect(doc.getNumberOfPages()).toBe(2);
    expect(rawText.startsWith('%PDF-')).toBe(true);
    expect(rawText).toContain('MARTHA DIAZ');
    expect(rawText).toContain('INE/2026/15-0039640');
    expect(rawText).toContain('Río Chico');
    expect(rawText).toContain('Estado Miranda');
    expect(rawText).toContain('Hombres');
    expect(rawText).toContain('Mujeres');
    expect(rawText).toContain('2.330.872');
    expect(rawText).toContain('Analista Responsable: Jennifer Vera');
    expect(rawText).toContain('LUIS AMADO IBARRA LOBO');
    expect(rawText).toContain('6.049.430');
    expect(rawText).toContain('40.982');
    // SÍ incrusta el sello en el Oficio No Rural
    expect(rawText).toContain('/Subtype /Image');

    // Si solo recibe watermark (sin sello ni cintillo), no incrusta la marca de agua del Rural
    const withoutSealDoc = buildOficioNoRuralPdfDocument({
      ...sampleInput(),
      assets: {
        logo: null,
        watermark: { data: fakePng, format: 'PNG' },
        seal: null,
        noRuralHeader: null,
      },
    });
    const withoutSealText = new TextDecoder('latin1').decode(
      new Uint8Array(withoutSealDoc.output('arraybuffer'))
    );
    expect(withoutSealText).not.toContain('/Subtype /Image');
  });

  it('rechaza la generación si faltan los datos temporales de población', () => {
    const input = sampleInput();
    expect(() =>
      buildOficioNoRuralPdfDocument({ ...input, noRuralPopulationRows: undefined })
    ).toThrow(/hombres y mujeres/i);
  });

  it('pagina la tabla No Rural cuando el analista ingresa muchos niveles territoriales', () => {
    const rows = Array.from({ length: 30 }, (_, index) => ({
      id: `parroquia-${index}`,
      entidadFederal: `Parroquia ${index + 1}`,
      hombres: index + 10,
      mujeres: index + 20,
    }));
    const doc = buildOficioNoRuralPdfDocument({
      ...sampleInput(),
      noRuralPopulationRows: rows,
    });

    expect(doc.getNumberOfPages()).toBeGreaterThan(2);
    expect(new TextDecoder('latin1').decode(doc.output('arraybuffer'))).toContain(
      'Parroquia 30'
    );
  });

  it('genera el Blob No Rural mediante el cargador diferido de plantillas', async () => {
    const blob = await generateOficioPdfBlobLazy({
      ...sampleInput(),
      assets: { logo: null, watermark: null },
    });

    expect(blob.type).toBe('application/pdf');
    expect(blob.size).toBeGreaterThan(2_000);
  });
});
