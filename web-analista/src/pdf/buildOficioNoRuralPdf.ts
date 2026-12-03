import type { jsPDF } from 'jspdf';
import {
  formatCedulaWithDots,
  formatSpanishLongDate,
} from '@ruralidad/shared';
import type { OficioPdfAssets } from './pdfAssetsLoader';
import {
  createOficioLetterDoc,
  drawSealOverlays,
  type OficioNoRuralPopulationRow,
  type OficioPageMetrics,
  type OficioPdfInput,
} from './pdfLayoutPrimitives';

export { OficioTemplateNotImplementedError } from './oficioTemplates';

const NO_RURAL_SIGNER_NAME = 'LUIS AMADO IBARRA LOBO';
const NO_RURAL_SIGNER_CARGO_LINES = [
  'GERENTE GENERAL',
  'DIVULGACIÓN ESTADÍSTICA',
  'INSTITUTO NACIONAL DE ESTADÍSTICA',
] as const;
const NO_RURAL_SIGNER_LEGAL_LINES = [
  '(Designado mediante Providencia INE/072 de la',
  'Presidencia de la República Bolivariana de Venezuela de fecha 01/08/2016',
  'y publicada en Gaceta Oficial No. 40.982 del 06/09/2016)',
] as const;

const NO_RURAL_CERTIFICATION_PREFIX = 'Yo, ';
const NO_RURAL_CERTIFICATION_SUFFIX =
  ', venezolano, mayor de edad, de este domicilio, portador de la Cédula de Identidad No. 6.049.430, en mi carácter de Gerente General de la Gerencia de Divulgación Estadística del Instituto Nacional de Estadística, conforme a la Gaceta Oficial No. 40.982 del 06 de septiembre de 2016, certifico: que el contenido de esta comunicación, son datos oficiales elaborados por este Instituto Nacional de Estadística.';

const NO_RURAL_MOTTO =
  '¡Hoy tenemos Patria y pase lo que pase en cualquier circunstancia seguiremos teniendo Patria!';

const NO_RURAL_FOOTER_LINES = [
  'Avenida José Félix Sosa, Altamira Sur, Torre Británica, Mezzanina 2,',
  'Municipio Chacao, Estado Miranda, Teléfonos: (0212) 201.02.60 / 201.02.05 / 201.02.74',
  'Portal Web: www.ine.gob.ve / Correo Electrónico del INE: inesau@ine.gob.ve',
] as const;

interface PreparedRow {
  lines: string[];
  total: number;
  hombres: number;
  mujeres: number;
  height: number;
}

function validatePopulationRows(
  rows: readonly OficioNoRuralPopulationRow[] | undefined
): OficioNoRuralPopulationRow[] {
  if (!rows || rows.length === 0) {
    throw new Error('Debe ingresar los datos de hombres y mujeres para generar el Oficio No Rural.');
  }

  for (const row of rows) {
    if (
      !row.entidadFederal.trim() ||
      !Number.isSafeInteger(row.hombres) ||
      !Number.isSafeInteger(row.mujeres) ||
      !Number.isSafeInteger(row.hombres + row.mujeres) ||
      row.hombres < 0 ||
      row.mujeres < 0
    ) {
      throw new Error('Los datos de población deben ser números enteros iguales o mayores que cero.');
    }
  }

  return [...rows];
}

function formatPopulation(value: number): string {
  return value.toLocaleString('es-VE');
}

function capitalizeSpanishMonth(longDate: string): string {
  return longDate.replace(/(\sde\s)([a-záéíóúñ])/i, (_, sep: string, first: string) => `${sep}${first.toUpperCase()}`);
}

function uniqueText(values: readonly string[]): string {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].join(', ');
}

/**
 * Cintillo horizontal institucional propio del Oficio No Rural (sin marca de agua ni sello).
 * Calcula las dimensiones manteniendo la relación de aspecto natural de la imagen (0% deformación).
 */
function drawNoRuralHeader(
  doc: jsPDF,
  metrics: OficioPageMetrics,
  assets?: Partial<OficioPdfAssets>
): void {
  const banner = assets?.noRuralHeader;
  if (banner) {
    const maxWidth = metrics.anchoPagina - 96;
    const maxHeight = 56;
    let drawW = maxWidth;
    let drawH = maxHeight;

    try {
      const props = doc.getImageProperties(banner.data);
      if (props && props.width > 0 && props.height > 0) {
        const aspect = props.width / props.height;
        drawW = maxWidth;
        drawH = drawW / aspect;
        if (drawH > maxHeight) {
          drawH = maxHeight;
          drawW = drawH * aspect;
        }
      }
    } catch {
      // Si el entorno no puede leer metadatos de imagen, mantiene el rectángulo por defecto
    }

    const drawX = (metrics.anchoPagina - drawW) / 2;
    const drawY = 26 + (maxHeight - drawH) / 2;
    doc.addImage(banner.data, banner.format, drawX, drawY, drawW, drawH, undefined, 'FAST');
  } else if (assets?.logo) {
    doc.addImage(assets.logo.data, assets.logo.format, metrics.margen, 34, 130, 36, undefined, 'FAST');
  }
  doc.setTextColor(0, 0, 0);
  doc.setDrawColor(0, 0, 0);
}

/** Bloque de firma centrado de la Gerencia General de Divulgación Estadística (sin sello digital). */
function drawNoRuralSignatureBlock(
  doc: jsPDF,
  metrics: OficioPageMetrics,
  startY: number
): number {
  const centerX = metrics.anchoPagina / 2;
  let y = startY;

  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'normal').setFontSize(9.5);
  doc.text('Atentamente,', centerX, y, { align: 'center' });

  y += 38;
  doc.setFont('helvetica', 'bold').setFontSize(9.5);
  doc.text(NO_RURAL_SIGNER_NAME, centerX, y, { align: 'center' });

  y += 12;
  doc.setFont('helvetica', 'normal').setFontSize(9);
  for (const line of NO_RURAL_SIGNER_CARGO_LINES) {
    doc.text(line, centerX, y, { align: 'center' });
    y += 11;
  }

  y += 1;
  doc.setFont('helvetica', 'normal').setFontSize(6.5);
  for (const line of NO_RURAL_SIGNER_LEGAL_LINES) {
    doc.text(line, centerX, y, { align: 'center' });
    y += 8;
  }

  return y;
}

function prepareRows(
  doc: jsPDF,
  metrics: OficioPageMetrics,
  rows: readonly OficioNoRuralPopulationRow[]
): PreparedRow[] {
  const col0Width = metrics.anchoUtil * 0.46;
  const padding = 6;
  const lineHeight = 12;

  doc.setFont('helvetica', 'bold').setFontSize(9);
  return rows.map((row) => {
    const rawLines = row.entidadFederal.split(/\r?\n/);
    const lines: string[] = [];
    for (const part of rawLines) {
      const wrapped = doc.splitTextToSize(part.trim(), col0Width - padding * 2) as string[];
      lines.push(...wrapped);
    }
    return {
      lines,
      hombres: row.hombres,
      mujeres: row.mujeres,
      total: row.hombres + row.mujeres,
      height: Math.max(22, lines.length * lineHeight + 8),
    };
  });
}

/**
 * Tabla académica minimalista (solo 3 líneas horizontales: borde superior, separador de encabezado
 * y borde inferior; sin bordes verticales ni relleno gris; todas las columnas centradas).
 */
function drawNoRuralPopulationTable(
  doc: jsPDF,
  metrics: OficioPageMetrics,
  startY: number,
  rows: readonly PreparedRow[],
  assets?: Partial<OficioPdfAssets>
): number {
  const x = metrics.margen;
  const widths = [
    metrics.anchoUtil * 0.46,
    metrics.anchoUtil * 0.18,
    metrics.anchoUtil * 0.18,
    metrics.anchoUtil * 0.18,
  ];
  const headers = ['Entidad Federal', 'Total', 'Hombres', 'Mujeres'];
  const headerHeight = 26;
  const lineHeight = 12;
  const rowLimit = metrics.altoPagina - 185;
  const continuationY = 115;

  const segments: PreparedRow[][] = [];
  let current: PreparedRow[] = [];
  let cursorY = startY + headerHeight;

  for (const row of rows) {
    if (current.length > 0 && cursorY + row.height > rowLimit) {
      segments.push(current);
      current = [];
      cursorY = continuationY + headerHeight;
    }
    current.push(row);
    cursorY += row.height;
  }
  segments.push(current);

  let lastBottomY = startY;
  segments.forEach((segmentRows, segmentIndex) => {
    let y = startY;
    if (segmentIndex > 0) {
      doc.addPage();
      drawNoRuralHeader(doc, metrics, assets);
      y = continuationY;
    }

    const totalHeight = headerHeight + segmentRows.reduce((sum, row) => sum + row.height, 0);

    doc.setDrawColor(60, 60, 60);
    doc.setLineWidth(0.75);
    doc.line(x, y, x + metrics.anchoUtil, y);
    doc.line(x, y + headerHeight, x + metrics.anchoUtil, y + headerHeight);
    doc.line(x, y + totalHeight, x + metrics.anchoUtil, y + totalHeight);

    doc.setTextColor(0, 0, 0);
    doc.setFont('helvetica', 'bold').setFontSize(9.5);
    let colX = x;
    headers.forEach((header, index) => {
      doc.text(header, colX + widths[index] / 2, y + 17, { align: 'center' });
      colX += widths[index];
    });

    let rowY = y + headerHeight;
    segmentRows.forEach((row) => {
      colX = x;
      // Columna 0: Entidad Federal centrada en negrita
      doc.setFont('helvetica', 'bold').setFontSize(9);
      const blockH = row.lines.length * lineHeight;
      const firstLineY = rowY + (row.height - blockH) / 2 + 9;
      row.lines.forEach((line, idx) => {
        doc.text(line, colX + widths[0] / 2, firstLineY + idx * lineHeight, { align: 'center' });
      });
      colX += widths[0];

      // Columnas numéricas centradas en estilo normal
      doc.setFont('helvetica', 'normal').setFontSize(9);
      const numY = rowY + row.height / 2 + 3;
      const numericValues = [
        formatPopulation(row.total),
        formatPopulation(row.hombres),
        formatPopulation(row.mujeres),
      ];
      numericValues.forEach((val, idx) => {
        doc.text(val, colX + widths[idx + 1] / 2, numY, { align: 'center' });
        colX += widths[idx + 1];
      });

      rowY += row.height;
    });

    lastBottomY = y + totalHeight;
  });

  doc.setDrawColor(0, 0, 0);
  return lastBottomY;
}

/** Dibuja el párrafo de certificación de Página 2 en tipografía serif cursiva con el firmante en negrita cursiva. */
function drawCertificationParagraph(doc: jsPDF, metrics: OficioPageMetrics, startY: number): number {
  const leftX = metrics.margen + 42;
  const maxWidth = metrics.anchoPagina - leftX * 2;
  const lineHeight = 17;

  const fullText = `${NO_RURAL_CERTIFICATION_PREFIX}${NO_RURAL_SIGNER_NAME}${NO_RURAL_CERTIFICATION_SUFFIX}`;
  doc.setFont('times', 'italic').setFontSize(11.5);
  const lines = doc.splitTextToSize(fullText, maxWidth) as string[];

  let y = startY;
  lines.forEach((line, idx) => {
    const isLast = idx === lines.length - 1;
    if (idx === 0 && line.startsWith(NO_RURAL_CERTIFICATION_PREFIX + NO_RURAL_SIGNER_NAME)) {
      const rest = line.slice((NO_RURAL_CERTIFICATION_PREFIX + NO_RURAL_SIGNER_NAME).length);
      doc.setFont('times', 'italic').setFontSize(11.5);
      doc.text(NO_RURAL_CERTIFICATION_PREFIX, leftX, y);
      const wPrefix = doc.getTextWidth(NO_RURAL_CERTIFICATION_PREFIX);

      doc.setFont('times', 'bolditalic').setFontSize(11.5);
      doc.text(NO_RURAL_SIGNER_NAME, leftX + wPrefix, y);
      const wName = doc.getTextWidth(NO_RURAL_SIGNER_NAME);

      doc.setFont('times', 'italic').setFontSize(11.5);
      doc.text(rest, leftX + wPrefix + wName, y);
    } else {
      doc.setFont('times', 'italic').setFontSize(11.5);
      doc.text(line, leftX, y, isLast ? undefined : { align: 'justify', maxWidth });
    }
    y += lineHeight;
  });

  return y;
}

function formatNoRuralOfficeNumber(numeroOficio: string, fechaEmision: Date | string): string {
  const rawNumber = numeroOficio.trim() || '01-0000001';
  const numberWithoutPrefix = rawNumber.replace(/^INE\/\d{4}\//i, '');
  const date = fechaEmision instanceof Date ? fechaEmision : new Date(fechaEmision);
  const yearMatch =
    typeof fechaEmision === 'string' ? /^(\d{4})-\d{2}-\d{2}/.exec(fechaEmision.trim()) : null;
  const year = yearMatch
    ? Number(yearMatch[1])
    : Number.isNaN(date.getTime())
      ? new Date().getFullYear()
      : date.getFullYear();

  return `INE/${year}/${numberWithoutPrefix}`;
}

/**
 * Genera el Oficio No Rural (Certificado de Población Urbana) de 2 páginas independiente del formato Rural:
 * - Página 1: Cintillo institucional, oficio/fecha, destinatario, saludo, párrafo, tabla de 3 líneas,
 *   Analista Responsable, NOTA y firma de Gerencia General de Divulgación Estadística (sin sello digital).
 * - Página 2: Certificación oficial en serif cursiva, firma, lema y pie institucional.
 */
export function buildOficioNoRuralPdfDocument(input: OficioPdfInput): jsPDF {
  const populationRows = validatePopulationRows(input.noRuralPopulationRows);
  const { doc, metrics } = createOficioLetterDoc();
  const { anchoPagina, altoPagina, margen, anchoUtil } = metrics;
  const assets = input.assets;

  const nombre = input.solicitanteNombre.trim().toUpperCase();
  const cedula = formatCedulaWithDots(input.solicitanteCedula);
  const numeroOficio = formatNoRuralOfficeNumber(input.numeroOficio, input.fechaEmision);
  const ciudad = input.ciudad.trim() || 'Caracas';
  const fechaEmision = capitalizeSpanishMonth(formatSpanishLongDate(input.fechaEmision));
  const analistaResponsable = (input.analistaResponsable || '').trim();

  /* ============================================================
     PÁGINA 1: COMUNICACIÓN Y CUADRO DE POBLACIÓN URBANA
  ============================================================ */
  drawNoRuralHeader(doc, metrics, assets);

  // Código de oficio a la izquierda en negrita cursiva
  doc.setFont('times', 'bolditalic').setFontSize(12);
  doc.text(numeroOficio, margen, 118);

  // Ciudad y fecha a la derecha
  doc.setFont('helvetica', 'normal').setFontSize(10);
  doc.text(`${ciudad}, ${fechaEmision}`, anchoPagina - margen, 148, { align: 'right' });

  // Bloque destinatario compacto
  let y = 176;
  doc.setFont('helvetica', 'normal').setFontSize(9.5);
  doc.text('Ciudadano (a):', margen, y);
  y += 14;
  doc.setFont('helvetica', 'bold').setFontSize(9.5);
  doc.text(nombre, margen, y);
  y += 13;
  doc.setFont('helvetica', 'normal').setFontSize(9.5);
  doc.text(`C.I. N° ${cedula}`, margen, y);
  y += 13;
  doc.text('Su Despacho. -', margen, y);
  y += 28;

  // Párrafo 1: saludo institucional
  const saludo =
    'Reciba primeramente un fraternal saludo Bolivariano, Chavista, Revolucionario y Socialista, Extensivo a todo el valioso equipo que le acompaña en tan honorable labor, que faciliten a nuestro Gobierno y al Colectivo del Trabajadoras y Trabajadores obtener la máxima eficiencia en el cumplimiento de los objetivos previstos en el Plan de la Patria y hacia un nuevo Estado de Justicia Social.';
  doc.setFont('helvetica', 'normal').setFontSize(9.5);
  const saludoLines = doc.splitTextToSize(saludo, anchoUtil) as string[];
  doc.text(saludoLines, margen, y, { align: 'justify', maxWidth: anchoUtil });
  y += saludoLines.length * 13 + 10;

  // Párrafo 2: referencia a certificación de datos poblacional
  const parroquiasList = [...new Set(input.periodos.map((p) => p.parroquia.trim()).filter(Boolean))];
  const censos = uniqueText(input.periodos.map((p) => p.censo || ''));
  const censosText = censos ? `Censo ${censos}` : 'Censo 2011';
  const ubicacionTexto =
    parroquiasList.length <= 1
      ? `dicho plantel se encuentra ubicado en la parroquia ${parroquiasList[0] || 'correspondiente'}`
      : `dichos planteles se encuentran ubicados en las parroquias ${parroquiasList.join(', ')}`;
  const textoOficio = `Tengo el honor de dirigirme a usted en hacer referencia a la solicitud de certificación de datos poblacional. De acuerdo con el criterio de Certificado de Ruralidad del INE, ${ubicacionTexto}, por lo cual se emite un certificado de Población Urbana base ${censosText}, tomando en cuenta su año de ingreso a la Unidad Educativa.`;
  const oficioLines = doc.splitTextToSize(textoOficio, anchoUtil) as string[];
  doc.text(oficioLines, margen, y, { align: 'justify', maxWidth: anchoUtil });
  y += oficioLines.length * 13 + 16;

  // Tabla minimalista de 3 líneas horizontales
  const preparedRows = prepareRows(doc, metrics, populationRows);
  const tableBottom = drawNoRuralPopulationTable(doc, metrics, y, preparedRows, assets);

  // Analista Responsable + NOTA + Firma
  const noteText =
    'NOTA: El INE determina la Ruralidad, considerando la Población para el momento censal, según el total de habitantes del Centro Poblado, es decir; para los casos de población menor de 2.500 habitantes lo considera como Rural y para los casos que sean mayor de 2.500 y más habitantes como Urbano.';
  doc.setFont('helvetica', 'normal').setFontSize(7.5);
  const noteLines = doc.splitTextToSize(noteText, anchoUtil) as string[];
  const finalBlockHeight = (analistaResponsable ? 14 : 0) + noteLines.length * 10 + 135;

  let finalY = tableBottom + 11;
  if (finalY + finalBlockHeight > altoPagina - 40) {
    doc.addPage();
    drawNoRuralHeader(doc, metrics, assets);
    finalY = 120;
  }

  if (analistaResponsable) {
    doc.setFont('helvetica', 'italic').setFontSize(7.5);
    doc.text(`Analista Responsable: ${analistaResponsable}`, margen, finalY);
    finalY += 15;
  } else {
    finalY += 6;
  }

  doc.setFont('helvetica', 'normal').setFontSize(7.5);
  doc.text(noteLines, margen, finalY, { align: 'justify', maxWidth: anchoUtil });
  finalY += noteLines.length * 10 + 26;

  const sealPlacements: { page: number; centerY: number }[] = [];
  sealPlacements.push({ page: doc.getNumberOfPages(), centerY: finalY + 48 });
  drawNoRuralSignatureBlock(doc, metrics, finalY);

  /* ============================================================
     PÁGINA 2: CERTIFICACIÓN OFICIAL DE DATOS
  ============================================================ */
  doc.addPage();
  drawNoRuralHeader(doc, metrics, assets);

  const afterCertY = drawCertificationParagraph(doc, metrics, 178);
  const page2SigY = Math.max(afterCertY + 55, 365);
  sealPlacements.push({ page: doc.getNumberOfPages(), centerY: page2SigY + 48 });
  drawNoRuralSignatureBlock(doc, metrics, page2SigY);

  // Lema institucional en negrita
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold').setFontSize(8);
  doc.text(NO_RURAL_MOTTO, anchoPagina / 2, altoPagina - 108, { align: 'center' });

  // Pie institucional de dirección y contacto
  doc.setTextColor(115, 115, 115);
  doc.setFont('helvetica', 'normal').setFontSize(7.5);
  NO_RURAL_FOOTER_LINES.forEach((line, idx) => {
    doc.text(line, anchoPagina / 2, altoPagina - 84 + idx * 11, { align: 'center' });
  });
  doc.setTextColor(0, 0, 0);

  drawSealOverlays(doc, metrics, assets?.seal, sealPlacements);
  return doc;
}

/** Genera el Oficio No Rural como `Blob`. */
export function buildOficioNoRuralPdfBlob(input: OficioPdfInput): Blob {
  return buildOficioNoRuralPdfDocument(input).output('blob');
}

/** Genera el Oficio No Rural como `Uint8Array`. */
export function buildOficioNoRuralPdfBytes(input: OficioPdfInput): Uint8Array {
  return new Uint8Array(buildOficioNoRuralPdfDocument(input).output('arraybuffer'));
}
