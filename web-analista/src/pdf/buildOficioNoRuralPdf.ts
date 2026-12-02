import type { jsPDF } from 'jspdf';
import {
  formatCedulaWithDots,
  formatSpanishLongDate,
} from '@ruralidad/shared';
import type { OficioPdfAssets } from './pdfAssetsLoader';
import {
  createOficioLetterDoc,
  drawArchiveFooter,
  drawInstitutionalHeader,
  drawOficioHeaderRight,
  drawRecipientBlock,
  drawSealOverlays,
  drawSignatureBlock,
  fontPt,
  type OficioNoRuralPopulationRow,
  type OficioPageMetrics,
  type OficioPdfInput,
} from './pdfLayoutPrimitives';

export { OficioTemplateNotImplementedError } from './oficioTemplates';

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

function prepareRows(
  doc: jsPDF,
  metrics: OficioPageMetrics,
  rows: readonly OficioNoRuralPopulationRow[]
): PreparedRow[] {
  const widths = [metrics.anchoUtil * 0.52, metrics.anchoUtil * 0.16, metrics.anchoUtil * 0.16, metrics.anchoUtil * 0.16];
  const padding = 5;
  const lineHeight = 12;

  doc.setFont('helvetica', 'normal').setFontSize(fontPt(8));
  return rows.map((row) => {
    const lines = doc.splitTextToSize(row.entidadFederal, widths[0] - padding * 2) as string[];
    return {
      lines,
      hombres: row.hombres,
      mujeres: row.mujeres,
      total: row.hombres + row.mujeres,
      height: Math.max(25, lines.length * lineHeight + 10),
    };
  });
}

function drawPopulationTable(
  doc: jsPDF,
  metrics: OficioPageMetrics,
  startY: number,
  rows: readonly PreparedRow[],
  assets?: Partial<OficioPdfAssets>
): number {
  const x = metrics.margen;
  const widths = [metrics.anchoUtil * 0.52, metrics.anchoUtil * 0.16, metrics.anchoUtil * 0.16, metrics.anchoUtil * 0.16];
  const headers = ['Entidad Federal', 'Total', 'Hombres', 'Mujeres'];
  const headerHeight = 26;
  const padding = 5;
  const rowLimit = metrics.altoPagina - 125;
  const continuationY = 145;
  const segments: PreparedRow[][] = [];
  let segment: PreparedRow[] = [];
  let cursorY = startY + headerHeight;

  for (const row of rows) {
    if (segment.length > 0 && cursorY + row.height > rowLimit) {
      segments.push(segment);
      segment = [];
      cursorY = continuationY + headerHeight;
    }
    segment.push(row);
    cursorY += row.height;
  }
  segments.push(segment);

  let lastBottomY = startY;
  segments.forEach((currentRows, segmentIndex) => {
    let y = startY;
    if (segmentIndex > 0) {
      doc.addPage();
      drawInstitutionalHeader(doc, metrics, assets);
      doc.setFont('helvetica', 'bold').setFontSize(fontPt(10));
      doc.text('POBLACIÓN URBANA (CONTINUACIÓN)', metrics.anchoPagina / 2, 125, {
        align: 'center',
      });
      y = continuationY;
    }

    const totalHeight = headerHeight + currentRows.reduce((sum, row) => sum + row.height, 0);
    doc.setDrawColor(140, 140, 140);
    doc.setLineWidth(0.5);
    doc.setFillColor(242, 244, 247);
    doc.rect(x, y, metrics.anchoUtil, headerHeight, 'FD');
    doc.rect(x, y, metrics.anchoUtil, totalHeight);

    let columnX = x;
    for (let index = 0; index < widths.length - 1; index++) {
      columnX += widths[index];
      doc.line(columnX, y, columnX, y + totalHeight);
    }
    let borderY = y + headerHeight;
    doc.line(x, borderY, x + metrics.anchoUtil, borderY);
    currentRows.forEach((row) => {
      borderY += row.height;
      doc.line(x, borderY, x + metrics.anchoUtil, borderY);
    });

    doc.setFont('helvetica', 'bold').setFontSize(fontPt(8));
    columnX = x;
    headers.forEach((header, index) => {
      const lines = doc.splitTextToSize(header, widths[index] - padding * 2) as string[];
      if (index === 0) {
        doc.text(lines, columnX + padding, y + 17, {
          maxWidth: widths[index] - padding * 2,
        });
      } else {
        doc.text(lines, columnX + widths[index] / 2, y + 17, {
          maxWidth: widths[index] - padding * 2,
          align: 'center',
        });
      }
      columnX += widths[index];
    });

    doc.setFont('helvetica', 'normal').setFontSize(fontPt(8));
    let rowY = y + headerHeight;
    currentRows.forEach((row) => {
      const values = [
        row.lines,
        formatPopulation(row.total),
        formatPopulation(row.hombres),
        formatPopulation(row.mujeres),
      ];
      columnX = x;
      values.forEach((value, index) => {
        if (index === 0) {
          doc.text(value, columnX + padding, rowY + 16, {
            maxWidth: widths[index] - padding * 2,
            align: 'left',
          });
        } else {
          doc.text(value, columnX + widths[index] / 2, rowY + row.height / 2 + 3, {
            maxWidth: widths[index] - padding * 2,
            align: 'center',
          });
        }
        columnX += widths[index];
      });
      rowY += row.height;
    });
    lastBottomY = y + totalHeight;
  });

  doc.setDrawColor(0, 0, 0);
  return lastBottomY;
}

function uniqueText(values: readonly string[]): string {
  return [...new Set(values.map((value) => value.trim()).filter(Boolean))].join(', ');
}

function drawFinalSection(
  doc: jsPDF,
  metrics: OficioPageMetrics,
  startY: number,
  input: OficioPdfInput,
  assets?: Partial<OficioPdfAssets>
): { page: number; centerY: number } {
  const { margen, anchoUtil, altoPagina } = metrics;
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(1));
  const noteLines = doc.splitTextToSize(
    'NOTA: El INE determina la Ruralidad, considerando la población para el momento censal. Segun el total de habitantes del Centro Poblado, es decir, para los casos de población menor de 2.500 habitantes lo considera como Rural y para los casos que sean mayor de 2.500 habitantes lo considera como Urbano.',
    anchoUtil
  ) as string[];
  const blockHeight = noteLines.length * 9 + 70;
  let y = startY + 14;

  if (y + blockHeight > altoPagina - 90) {
    doc.addPage();
    drawInstitutionalHeader(doc, metrics, assets);
    y = 150;
  }

  doc.setFont('helvetica', 'normal').setFontSize(fontPt(7.5));
  doc.text(noteLines, margen, y, { align: 'justify', maxWidth: anchoUtil });
  y += noteLines.length * 9 + 55;

  const signatureGap = 28;
  const placement = { page: doc.getNumberOfPages(), centerY: y + signatureGap };
  drawSignatureBlock(doc, metrics, input.firmanteNombre, input.firmanteCargo, y, {
    gapAfterAtentamente: signatureGap,
    gapAfterNombre: 10,
  });

  const footerLines = input.piePagina
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  drawArchiveFooter(doc, metrics, input.codigoReferencia, footerLines);
  return placement;
}

/** Genera el Oficio No Rural con los datos demográficos temporales ingresados por el analista. */
export function buildOficioNoRuralPdfDocument(input: OficioPdfInput): jsPDF {
  const populationRows = validatePopulationRows(input.noRuralPopulationRows);
  const { doc, metrics } = createOficioLetterDoc();
  const { anchoPagina, margen, anchoUtil } = metrics;
  const assets = input.assets;
  const nombre = input.solicitanteNombre.trim();
  const cedula = formatCedulaWithDots(input.solicitanteCedula);
  const numeroOficio = input.numeroOficio.trim() || '01-0000001';
  const ciudad = input.ciudad.trim() || 'Caracas';
  const fechaEmision = formatSpanishLongDate(input.fechaEmision);

  drawInstitutionalHeader(doc, metrics, assets);
  drawOficioHeaderRight(doc, metrics, numeroOficio, ciudad, fechaEmision);

  let y = drawRecipientBlock(doc, metrics, nombre, cedula, 190, 'Su Despacho.-');
  const saludo =
    'Reciba primeramente un fraternal saludo Bolivariano, Chavista, Revolucionario y Socialista, extensivo a todo el valioso equipo que le acompaña en tan honorable labor, para facilitar a nuestro Gobierno y al Colectivo de Trabajadores y Trabajadoras la máxima eficiencia en el cumplimiento de los objetivos previstos en el Plan de la Patria y hacia un nuevo Estado de Justicia Social.';
  doc.setFont('helvetica', 'normal').setFontSize(fontPt(8.5));
  const saludoLines = doc.splitTextToSize(saludo, anchoUtil) as string[];
  doc.text(saludoLines, margen, y, { align: 'justify', maxWidth: anchoUtil });
  y += saludoLines.length * 13 + 8;

  const parroquias = uniqueText(input.periodos.map((periodo) => periodo.parroquia));
  const censos = uniqueText(input.periodos.map((periodo) => periodo.censo || ''));
  const parroquiasText = parroquias || 'la parroquia correspondiente';
  const censosText = censos ? `Censo ${censos}` : 'los datos censales disponibles';
  const textoOficio = `Tengo el honor de dirigirme a usted en referencia a su solicitud de certificación de datos poblacionales. De acuerdo con el criterio de Certificado de Ruralidad del INE, los planteles asociados a esta solicitud se encuentran ubicados en ${parroquiasText}, por lo cual se emite un certificado de Población Urbana con base en ${censosText}, tomando en cuenta los años de ingreso a las Unidades Educativas.`;
  const oficioLines = doc.splitTextToSize(textoOficio, anchoUtil) as string[];
  doc.text(oficioLines, margen, y, { align: 'justify', maxWidth: anchoUtil });
  y += oficioLines.length * 13 + 18;

  doc.setFont('helvetica', 'bold').setFontSize(fontPt(9));
  doc.text('POBLACIÓN URBANA', anchoPagina / 2, y, { align: 'center' });
  y += 14;

  const preparedRows = prepareRows(doc, metrics, populationRows);
  const tableBottom = drawPopulationTable(doc, metrics, y, preparedRows, assets);
  const sealPlacement = drawFinalSection(doc, metrics, tableBottom, input, assets);
  drawSealOverlays(doc, metrics, assets?.seal, [sealPlacement]);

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
