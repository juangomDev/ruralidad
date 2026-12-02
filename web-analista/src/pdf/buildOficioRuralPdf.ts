import type { jsPDF } from 'jspdf';
import {
  DEFAULT_OFICIO_FUENTE,
  DEFAULT_OFICIO_NOTA_CENSAL,
  formatCedulaWithDots,
  formatSpanishLongDate,
  type PeriodoCombinado,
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
  type OficioPageMetrics,
  type OficioPdfInput,
} from './pdfLayoutPrimitives';

interface TableSegment {
  rows: string[][][];
  rowHeights: number[];
}

function dibujarTablaRegistrosPDF(
  doc: jsPDF,
  metrics: OficioPageMetrics,
  startY: number,
  filas: readonly PeriodoCombinado[],
  assets?: Partial<OficioPdfAssets>
): number {
  const x = metrics.margen;
  const anchoTotal = metrics.anchoUtil;
  const encabezados = ['Centro Poblado', 'Entidad', 'Municipio', 'Parroquia', 'Población', 'Censo'];
  const proporciones = [0.22, 0.17, 0.18, 0.19, 0.14, 0.1];
  const margenCelda = 4;
  const anchos = proporciones.map((p) => p * anchoTotal);
  const altoFilaBase = 21;
  const espacioSuperiorTexto = 14;
  const espacioInferiorTexto = 7;
  const limiteInferiorPagina = metrics.altoPagina - 70;
  const yContinuacion = 130;

  doc.setFontSize(fontPt(8));
  const altoLinea = doc.getLineHeight();

  const textoEncabezados = encabezados.map((texto, indice) =>
    doc.splitTextToSize(texto, anchos[indice] - margenCelda * 2) as string[]
  );

  const lineasPorFila = filas.map((fila) => {
    const poblacionTexto =
      typeof fila.poblacion === 'number' && !Number.isNaN(fila.poblacion)
        ? String(fila.poblacion)
        : '—';
    const celdas = [
      fila.centro_poblado || '',
      fila.estado || '',
      fila.municipio || '',
      fila.parroquia || '',
      poblacionTexto,
      fila.censo || '2011',
    ];
    return celdas.map(
      (texto, indice) => doc.splitTextToSize(String(texto), anchos[indice] - margenCelda * 2) as string[]
    );
  });

  const alturaParaLineas = (cantidad: number): number =>
    Math.max(altoFilaBase, espacioSuperiorTexto + (cantidad - 1) * altoLinea + espacioInferiorTexto);

  const alturaEncabezado = alturaParaLineas(
    Math.max(...textoEncabezados.map((lineas) => lineas.length))
  );
  const alturasFilas = lineasPorFila.map((celdas) =>
    alturaParaLineas(Math.max(...celdas.map((lineas) => lineas.length)))
  );

  const segments: TableSegment[] = [];
  let currentRows: string[][][] = [];
  let currentHeights: number[] = [];
  let cursorY = startY + alturaEncabezado;

  for (let i = 0; i < lineasPorFila.length; i++) {
    const h = alturasFilas[i];
    if (currentRows.length > 0 && cursorY + h > limiteInferiorPagina) {
      segments.push({ rows: currentRows, rowHeights: currentHeights });
      currentRows = [];
      currentHeights = [];
      cursorY = yContinuacion + alturaEncabezado;
    }
    currentRows.push(lineasPorFila[i]);
    currentHeights.push(h);
    cursorY += h;
  }
  segments.push({ rows: currentRows, rowHeights: currentHeights });

  let lastBottomY = startY;

  segments.forEach((segment, segIdx) => {
    let segY = startY;
    if (segIdx > 0) {
      doc.addPage();
      drawInstitutionalHeader(doc, metrics, assets);
      segY = yContinuacion;
    }

    const alturaTotal =
      alturaEncabezado + segment.rowHeights.reduce((total, altura) => total + altura, 0);

    doc.setFontSize(fontPt(8));
    doc.setDrawColor(140, 140, 140);
    doc.setLineWidth(0.5);

    doc.setFillColor(242, 244, 247);
    doc.rect(x, segY, anchoTotal, alturaEncabezado, 'FD');
    doc.rect(x, segY, anchoTotal, alturaTotal);

    const posicionesFilas = [segY + alturaEncabezado];
    segment.rowHeights.forEach((altura) => {
      posicionesFilas.push(posicionesFilas[posicionesFilas.length - 1] + altura);
    });
    posicionesFilas.forEach((posicion) => {
      doc.line(x, posicion, x + anchoTotal, posicion);
    });

    let cx = x;
    for (let j = 0; j < anchos.length - 1; j++) {
      cx += anchos[j];
      doc.line(cx, segY, cx, segY + alturaTotal);
    }

    doc.setFont('helvetica', 'bold');
    cx = x;
    textoEncabezados.forEach((lineas, j) => {
      if (j >= 4) {
        doc.text(lineas, cx + anchos[j] / 2, segY + 14, {
          maxWidth: anchos[j] - margenCelda * 2,
          align: 'center',
        });
      } else {
        doc.text(lineas, cx + margenCelda, segY + espacioSuperiorTexto, {
          maxWidth: anchos[j] - margenCelda * 2,
        });
      }
      cx += anchos[j];
    });

    doc.setFont('helvetica', 'normal');
    let filaY = segY + alturaEncabezado;
    segment.rows.forEach((celdas, i) => {
      cx = x;
      celdas.forEach((lineas, j) => {
        if (j >= 4) {
          doc.text(lineas, cx + anchos[j] / 2, filaY + segment.rowHeights[i] / 2 + 3, {
            maxWidth: anchos[j] - margenCelda * 2,
            align: 'center',
          });
        } else {
          doc.text(lineas, cx + margenCelda, filaY + espacioSuperiorTexto, {
            maxWidth: anchos[j] - margenCelda * 2,
          });
        }
        cx += anchos[j];
      });
      filaY += segment.rowHeights[i];
    });

    lastBottomY = segY + alturaTotal;
  });

  doc.setDrawColor(0, 0, 0);
  return lastBottomY;
}

/**
 * Plantilla oficial de **Oficio Rural** (Constancia de Ruralidad INE):
 * paridad visual 1:1 en formato Carta (`612×792 pt`, margen `72 pt`, marca de agua `32°`, 2+ páginas).
 */
export function buildOficioRuralPdfDocument(input: OficioPdfInput): jsPDF {
  const { doc, metrics } = createOficioLetterDoc();
  const { anchoPagina, altoPagina, margen, anchoUtil } = metrics;

  const nombre = input.solicitanteNombre.trim();
  const cedulaFormateada = formatCedulaWithDots(input.solicitanteCedula);
  const numeroOficio = input.numeroOficio.trim() || '01-0000001';
  const ciudad = input.ciudad.trim() || 'Caracas';
  const fechaEmisionTexto = formatSpanishLongDate(input.fechaEmision);
  const fechaSolicitudTexto = formatSpanishLongDate(input.fechaSolicitud);
  const firmanteNombre = input.firmanteNombre.trim() || 'Arold Santana';
  const firmanteCargo = input.firmanteCargo.trim() || 'Gerente de Servicios de Atención al Usuario';
  const codigoRef = input.codigoReferencia.trim();
  const piePaginaOficial = input.piePagina
    .split(/\r?\n/)
    .map((linea) => linea.trim())
    .filter(Boolean);

  /* ============================================================
     PÁGINA 1: COMUNICACIÓN OFICIAL
  ============================================================ */
  drawInstitutionalHeader(doc, metrics, input.assets);
  drawOficioHeaderRight(doc, metrics, numeroOficio, ciudad, fechaEmisionTexto);

  let y = drawRecipientBlock(doc, metrics, nombre, cedulaFormateada, 220);
  const sealPlacements: { page: number; centerY: number }[] = [];

  const parrafo1 = `Tengo el agrado de dirigirme a usted, en la oportunidad de dar respuesta a su solicitud de fecha ${fechaSolicitudTexto}, en la cual requiere información sobre los habitantes de los Centros Poblados del país.`;
  const parrafo2 =
    'A este respecto cumplo con remitirle anexo a la presente, un cuadro contentivo de la información por usted solicitada.';

  doc.setFont('helvetica', 'normal').setFontSize(fontPt(10.5));
  const lineasP1 = doc.splitTextToSize(parrafo1, anchoUtil) as string[];
  doc.text(lineasP1, margen, y, { align: 'justify', maxWidth: anchoUtil });
  y += lineasP1.length * 15 + 5;

  const lineasP2 = doc.splitTextToSize(parrafo2, anchoUtil) as string[];
  doc.text(lineasP2, margen, y, { align: 'justify', maxWidth: anchoUtil });
  y += lineasP2.length * 15 + 60;

  sealPlacements.push({ page: 1, centerY: y + 65 });
  drawSignatureBlock(doc, metrics, firmanteNombre, firmanteCargo, y);
  drawArchiveFooter(doc, metrics, codigoRef, piePaginaOficial);

  /* ============================================================
     PÁGINA 2: CUADRO DE CENTROS POBLADOS
  ============================================================ */
  doc.addPage();
  drawInstitutionalHeader(doc, metrics, input.assets);

  doc.setFont('helvetica', 'bold').setFontSize(fontPt(11));
  doc.text('POBLACIÓN DE CENTROS POBLADOS', anchoPagina / 2, 130, { align: 'center' });

  doc.setFont('helvetica', 'normal').setFontSize(fontPt(9.5));
  doc.text(`N° ${numeroOficio}`, anchoPagina - margen, 170, { align: 'right' });
  doc.text(`${ciudad}, ${fechaEmisionTexto}`, anchoPagina - margen, 180, { align: 'right' });

  doc.text(`Nombre y Apellido: ${nombre}`, anchoPagina - margen, 230, { align: 'right' });
  doc.text(`C.I. N° ${cedulaFormateada}`, anchoPagina - margen, 245, { align: 'right' });

  const yFinTabla = dibujarTablaRegistrosPDF(doc, metrics, 253, input.periodos, input.assets);

  const alturaRequeridaFirma = 190;
  let ySeccionFinal = yFinTabla + 20;

  if (ySeccionFinal + alturaRequeridaFirma > altoPagina - 50) {
    doc.addPage();
    drawInstitutionalHeader(doc, metrics, input.assets);
    ySeccionFinal = 150;
  }

  doc.setFont('helvetica', 'normal').setFontSize(fontPt(8));
  const lineasNota = doc.splitTextToSize(DEFAULT_OFICIO_NOTA_CENSAL, anchoUtil) as string[];
  doc.text(lineasNota, margen, ySeccionFinal, { align: 'justify', maxWidth: anchoUtil });
  ySeccionFinal += lineasNota.length * 10 + 12;

  doc.setFont('helvetica', 'normal').setFontSize(fontPt(8.5));
  doc.text(DEFAULT_OFICIO_FUENTE, margen, ySeccionFinal);
  ySeccionFinal += 45;

  const signatureGap = 50;
  sealPlacements.push({
    page: doc.getNumberOfPages(),
    centerY: ySeccionFinal + signatureGap,
  });
  drawSignatureBlock(doc, metrics, firmanteNombre, firmanteCargo, ySeccionFinal, {
    gapAfterAtentamente: signatureGap,
    gapAfterNombre: 14,
  });

  doc.setFont('helvetica', 'normal').setFontSize(fontPt(8.5));
  doc.text(codigoRef, margen, altoPagina - 55);

  drawSealOverlays(doc, metrics, input.assets?.seal, sealPlacements);
  return doc;
}

/** Genera el Oficio Rural como `Blob`. */
export function buildOficioRuralPdfBlob(input: OficioPdfInput): Blob {
  return buildOficioRuralPdfDocument(input).output('blob');
}

/** Genera el Oficio Rural como `Uint8Array`. */
export function buildOficioRuralPdfBytes(input: OficioPdfInput): Uint8Array {
  return new Uint8Array(buildOficioRuralPdfDocument(input).output('arraybuffer'));
}
